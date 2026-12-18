#include "svy_gps_uart.h"

#include "svy_board.h"

#include "driver/gpio.h"
#include "driver/uart.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#include <string.h>

static const char *TAG = "gps";

/* One 10 Hz burst is <= ~600 bytes; 2 KB RX ring = >300 ms of slack. */
#define GPS_RX_BUFFER   2048
#define GPS_EVENT_QUEUE 16
#define GPS_TASK_STACK  4096
#define GPS_TASK_PRIO   6

_Static_assert(SVY_NMEA_SKY_MAX <= 64u, "svy_gps_sky_t.used_mask has 64 bits");

static svy_gps_t s_gps;
static SemaphoreHandle_t s_lock;
static QueueHandle_t s_events;
static uint32_t s_overflows;

static void gps_task(void *arg)
{
    (void)arg;
    static uint8_t buf[256];
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    while (true) {
        uart_event_t ev;
        /* 1 s timeout keeps the watchdog fed while the module is missing. */
        if (xQueueReceive(s_events, &ev, pdMS_TO_TICKS(1000)) == pdTRUE) {
            if (ev.type == UART_FIFO_OVF || ev.type == UART_BUFFER_FULL) {
                uart_flush_input(SVY_BOARD_GPS_UART);
                xQueueReset(s_events);
                xSemaphoreTake(s_lock, portMAX_DELAY);
                s_overflows++;
                xSemaphoreGive(s_lock);
            } else if (ev.type == UART_DATA) {
                size_t pending = ev.size;
                while (pending > 0u) {
                    const int n = uart_read_bytes(SVY_BOARD_GPS_UART, buf,
                                                  pending < sizeof(buf) ? pending : sizeof(buf), 0);
                    if (n <= 0) {
                        break;
                    }
                    /* Timestamp after the read: UART latency for one
                     * sentence (~60 B x 87 us = 5 ms) is below GPS noise. */
                    const uint32_t now = svy_uptime_ms();
                    xSemaphoreTake(s_lock, portMAX_DELAY);
                    svy_gps_feed(&s_gps, buf, (size_t)n, now);
                    xSemaphoreGive(s_lock);
                    pending -= (size_t)n;
                }
            }
        }
        esp_task_wdt_reset();
    }
}

esp_err_t svy_gps_uart_start(void)
{
    s_lock = xSemaphoreCreateMutex();
    if (s_lock == NULL) {
        return ESP_ERR_NO_MEM;
    }
    svy_gps_init(&s_gps);

    const uart_config_t cfg = {
        .baud_rate = (int)SVY_BOARD_GPS_BAUD,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };
    esp_err_t err = uart_driver_install(SVY_BOARD_GPS_UART, GPS_RX_BUFFER, 0, GPS_EVENT_QUEUE,
                                        &s_events, 0);
    if (err == ESP_OK) err = uart_param_config(SVY_BOARD_GPS_UART, &cfg);
    if (err == ESP_OK) {
        err = uart_set_pin(SVY_BOARD_GPS_UART, SVY_BOARD_GPS_TX_GPIO, SVY_BOARD_GPS_RX_GPIO,
                           UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE);
    }
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "UART%d setup failed: %s", SVY_BOARD_GPS_UART, esp_err_to_name(err));
        return err;
    }
    /* Missing module = idle-high line instead of floating noise. */
    gpio_pullup_en(SVY_BOARD_GPS_RX_GPIO);
    if (xTaskCreate(gps_task, "gps", GPS_TASK_STACK, NULL, GPS_TASK_PRIO, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "UART%d RX GPIO%d TX GPIO%d at %u baud", SVY_BOARD_GPS_UART,
             SVY_BOARD_GPS_RX_GPIO, SVY_BOARD_GPS_TX_GPIO, (unsigned)SVY_BOARD_GPS_BAUD);
    return ESP_OK;
}

void svy_gps_get_snapshot(uint32_t now_ms, svy_gps_snapshot_t *out)
{
    memset(out, 0, sizeof(*out));
    if (s_lock == NULL) {
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const svy_nmea_fix_t *f = &s_gps.parser.fix;
    out->status = svy_gps_status(&s_gps, now_ms);
    out->has_position = f->has_position;
    out->lat_e7 = f->latitude_e7;
    out->lon_e7 = f->longitude_e7;
    out->alt_dm = f->altitude_dm;
    out->hdop_centi = f->hdop_centi;
    out->speed_dkmh = f->speed_dkmh;
    out->course_cdeg = f->course_cdeg;
    out->sats = f->satellites;
    out->time_valid = svy_gps_unix_at(&s_gps, now_ms, &out->unix_s, &out->unix_ms);
    out->sentences = s_gps.parser.sentence_count;
    out->errors = s_gps.parser.error_count;
    out->err_binary = s_gps.parser.err_binary;
    out->err_long = s_gps.parser.err_long;
    out->err_checksum = s_gps.parser.err_checksum;
    out->err_format = s_gps.parser.err_format;
    memcpy(out->last_bad, s_gps.parser.last_bad, sizeof(out->last_bad));
    out->uart_overflows = s_overflows;
    xSemaphoreGive(s_lock);
}

void svy_gps_get_sky(uint32_t now_ms, svy_gps_sky_t *out)
{
    memset(out, 0, sizeof(*out));
    out->pdop_centi = out->hdop_centi = out->vdop_centi = SVY_DOP_NONE;
    if (s_lock == NULL) {
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const svy_nmea_sky_t *sky = &s_gps.parser.sky;
    out->seen = s_gps.sky_seen;
    out->age_ms = s_gps.sky_seen ? (uint32_t)(now_ms - s_gps.sky_ms) : 0u;
    out->fix_mode = sky->fix_mode;
    out->pdop_centi = sky->pdop_centi;
    out->hdop_centi = s_gps.parser.fix.hdop_centi;
    out->vdop_centi = sky->vdop_centi;
    out->count = sky->count;
    out->dropped = sky->dropped;
    memcpy(out->sats, sky->sats, sizeof(sky->sats[0]) * sky->count);
    for (uint8_t i = 0u; i < sky->count; ++i) {
        if (svy_nmea_sat_used(sky, sky->sats[i].system, sky->sats[i].prn)) {
            out->used_mask |= 1ULL << i;
        }
    }
    xSemaphoreGive(s_lock);
}

bool svy_gps_get_position_at(uint32_t t_ms, svy_position_t *out)
{
    if (s_lock == NULL) {
        memset(out, 0, sizeof(*out));
        return false;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const bool ok = svy_gps_position_at(&s_gps, t_ms, out);
    xSemaphoreGive(s_lock);
    return ok;
}

bool svy_gps_get_unix_at(uint32_t t_ms, uint32_t *unix_s, uint16_t *ms)
{
    if (s_lock == NULL) {
        return false;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const bool ok = svy_gps_unix_at(&s_gps, t_ms, unix_s, ms);
    xSemaphoreGive(s_lock);
    return ok;
}

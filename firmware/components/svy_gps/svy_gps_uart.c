#include "svy_gps_uart.h"

#include "svy_board.h"
#include "svy_ubx.h"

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

/* Software RX ring. The reader task stops whenever a flash operation turns
 * the cache off (LittleFS writes, the usage walk: up to ~230 ms measured) or
 * when a higher-priority task runs; the UART ISR (IRAM) keeps filling the
 * ring meanwhile. 8 KB = ~700 ms at the line's full 11.5 KB/s, ~1.7 s at the
 * configured ~4.7 KB/s. Internal RAM (the driver requires it). */
#define GPS_RX_BUFFER   8192
#define GPS_EVENT_QUEUE 16
#define GPS_TASK_STACK  4096
#define GPS_TASK_PRIO   6
/* Core 1: away from the Wi-Fi task (prio 23, core 0) and its scan bursts. */
#define GPS_TASK_CORE   1
/* Resend the output config at most this often while the module still looks
 * unconfigured (UBX bytes, or it just started talking). */
#define GPS_CFG_RETRY_MS 10000u
#define GPS_CFG_MAX_TRIES 5u

_Static_assert(SVY_NMEA_SKY_MAX <= 64u, "svy_gps_sky_t.used_mask has 64 bits");

static svy_gps_t s_gps;
static SemaphoreHandle_t s_lock;
static QueueHandle_t s_events;
static uint32_t s_overflows;

/* Output config state, gps task only. */
static bool s_cfg_talking;         /* module produced valid NMEA recently */
static bool s_cfg_ever_sent;
static uint32_t s_cfg_sent_ms;
static uint32_t s_cfg_err_binary;
static uint32_t s_cfg_count;       /* sent since boot */
static uint32_t s_cfg_tries;       /* sent since the module (re)appeared */

static void send_config(uint32_t now)
{
    static uint8_t frame[SVY_UBX_CONFIG_FRAME_MAX];
    const size_t n = svy_ubx_gps_config(frame, sizeof(frame));
    if (n == 0u) {
        return;
    }
    /* 78 B < 128 B TX FIFO: no TX ring needed, returns at once. */
    (void)uart_write_bytes(SVY_BOARD_GPS_UART, frame, n);
    s_cfg_ever_sent = true;
    s_cfg_sent_ms = now;
    s_cfg_count++;
    ESP_LOGI(TAG, "output config sent (#%lu): GGA/RMC/GSA 10 Hz, GSV 1 Hz, UBX off",
             (unsigned long)s_cfg_count);
}

/* (Re)configures the module when it starts talking (boot, hot plug, power
 * cycle) and when UBX binary shows up again (it lost the RAM/BBR setting). */
static void maybe_configure(uint32_t now)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    const svy_gps_status_t st = svy_gps_status(&s_gps, now);
    const uint32_t err_binary = s_gps.parser.err_binary;
    xSemaphoreGive(s_lock);

    if (st == SVY_GPS_NOT_PRESENT || st == SVY_GPS_STALE) {
        s_cfg_talking = false;
        s_cfg_err_binary = err_binary;
        return;
    }
    bool want = false;
    if (!s_cfg_talking) {
        s_cfg_talking = true;
        s_cfg_tries = 0u;
        want = true;
    }
    if (err_binary != s_cfg_err_binary) {
        s_cfg_err_binary = err_binary;
        want = true;
    }
    if (want && s_cfg_tries < GPS_CFG_MAX_TRIES &&
        (!s_cfg_ever_sent || (uint32_t)(now - s_cfg_sent_ms) >= GPS_CFG_RETRY_MS)) {
        send_config(now);
        if (++s_cfg_tries == GPS_CFG_MAX_TRIES) {
            /* Not a u-blox M10, or GPIO15 -> GPS RX not wired: live with the
             * factory output (more overflow risk), stop spamming. */
            ESP_LOGW(TAG, "module still sends UBX after %u configs; giving up until it reconnects",
                     (unsigned)GPS_CFG_MAX_TRIES);
        }
    }
}

/* Reads everything buffered. Overflows never discard the ring: the bytes in
 * it are intact, only those that arrived while the FIFO was full are lost,
 * and the parser drops the cut line by checksum and resyncs on '$'. */
static void drain(void)
{
    static uint8_t buf[256];
    while (true) {
        size_t avail = 0u;
        if (uart_get_buffered_data_len(SVY_BOARD_GPS_UART, &avail) != ESP_OK || avail == 0u) {
            return;
        }
        const int n = uart_read_bytes(SVY_BOARD_GPS_UART, buf, avail < sizeof(buf) ? avail : sizeof(buf), 0);
        if (n <= 0) {
            return;
        }
        /* Timestamp after the read: UART latency for one sentence
         * (~60 B x 87 us = 5 ms) is below GPS noise. */
        const uint32_t now = svy_uptime_ms();
        xSemaphoreTake(s_lock, portMAX_DELAY);
        svy_gps_feed(&s_gps, buf, (size_t)n, now);
        xSemaphoreGive(s_lock);
    }
}

static void gps_task(void *arg)
{
    (void)arg;
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    while (true) {
        uart_event_t ev;
        /* 1 s timeout keeps the watchdog fed while the module is missing. */
        if (xQueueReceive(s_events, &ev, pdMS_TO_TICKS(1000)) == pdTRUE) {
            if (ev.type == UART_FIFO_OVF || ev.type == UART_BUFFER_FULL) {
                xSemaphoreTake(s_lock, portMAX_DELAY);
                s_overflows++;
                xSemaphoreGive(s_lock);
            }
        }
        /* Drain on every wake-up, whatever the event: a full event queue
         * drops UART_DATA events, never the data itself. */
        drain();
        maybe_configure(svy_uptime_ms());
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
    if (xTaskCreatePinnedToCore(gps_task, "gps", GPS_TASK_STACK, NULL, GPS_TASK_PRIO, NULL, GPS_TASK_CORE) !=
        pdPASS) {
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

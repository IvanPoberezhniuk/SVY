#include "svy_link.h"

#include "svy_api.h"
#include "svy_app.h"
#include "svy_board.h"
#include "svy_frame.h"

#include "driver/uart.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/ringbuf.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "sdkconfig.h"

#include <stdarg.h>
#include <stdio.h>
#include <string.h>

static const char *TAG = "link";

#define LINK_UART        UART_NUM_0
#define LINK_TX_GPIO     43
#define LINK_RX_GPIO     44
#define RX_BUF_BYTES     2048
#define TX_BUF_BYTES     8192
#define TX_CHUNK_BYTES   1024u     /* ~11 ms at 921600 baud, about one tick */
#define TX_ITEM_OVERHEAD 64u       /* driver's ring items around one write */
#define TX_STALL_MS      1000u     /* 8 KB drains in ~89 ms: longer = UART dead */
#define REQ_WIRE_MAX     1536u     /* "<METHOD> <PATH>\n" + 1 KB body, COBS'd */
#define ATTACH_MS        5000u
#define STATUS_MS        1000u
#define LOG_RING_BYTES   4096u
#define LOG_LINE_MAX     200
#define TASK_STACK       6144
#define TASK_PRIO        4

static uint8_t s_rx_buf[REQ_WIRE_MAX];
static svy_frame_decoder_t s_dec;
static uint8_t s_tx[SVY_FRAME_WIRE_MAX];
static RingbufHandle_t s_logs;
static vprintf_like_t s_prev_vprintf;
static volatile bool s_attached;
/* Log pieces are joined into whole lines (the Wi-Fi blob prints the "W (t)
 * wifi:" prefix and the message in separate calls). */
static SemaphoreHandle_t s_line_lock;      /* guards s_piece, s_line, s_line_len */
static StaticSemaphore_t s_line_lock_buf;
static char s_piece[LOG_LINE_MAX];
static char s_line[LOG_LINE_MAX];
static size_t s_line_len;
static uint32_t s_last_rx_ms;

/* ---- sending ------------------------------------------------------------ */

/* uart_write_bytes() spins while its TX ring is full (IDF uart_tx_all), which
 * starves every lower-priority task on this core: a download of more than
 * ~10 s tripped the task watchdog (bench 2026-12-20). So sleep until the ring
 * has room, then write a piece that fits. */
static esp_err_t tx_write(const uint8_t *data, size_t len)
{
    while (len > 0u) {
        const size_t n = len < TX_CHUNK_BYTES ? len : TX_CHUNK_BYTES;
        const uint32_t start = svy_uptime_ms();
        size_t room = 0u;
        while (uart_get_tx_buffer_free_size(LINK_UART, &room) == ESP_OK && room < n + TX_ITEM_OVERHEAD) {
            if ((uint32_t)(svy_uptime_ms() - start) >= TX_STALL_MS) {
                return ESP_ERR_TIMEOUT;
            }
            vTaskDelay(1);
        }
        if (uart_write_bytes(LINK_UART, data, n) != (int)n) {
            return ESP_FAIL;
        }
        data += n;
        len -= n;
    }
    return ESP_OK;
}

static esp_err_t send_frame(svy_frame_type_t type, uint16_t id, const void *payload, size_t len)
{
    const size_t n = svy_frame_encode(type, id, payload, len, s_tx, sizeof(s_tx));
    if (n == 0u) {
        return ESP_ERR_INVALID_SIZE;
    }
    esp_task_wdt_reset();
    return tx_write(s_tx, n);      /* ~45 ms for a full frame at 921600 baud */
}

typedef struct {
    uint16_t id;
} resp_ctx_t;

static esp_err_t out_head(svy_api_out_t *out, uint16_t status, svy_api_kind_t kind, uint32_t total)
{
    const resp_ctx_t *c = out->ctx;
    const uint8_t p[7] = {(uint8_t)status, (uint8_t)(status >> 8), (uint8_t)kind,
                          (uint8_t)total, (uint8_t)(total >> 8), (uint8_t)(total >> 16),
                          (uint8_t)(total >> 24)};
    return send_frame(SVY_FRAME_RESP_HEAD, c->id, p, sizeof(p));
}

static esp_err_t out_data(svy_api_out_t *out, const void *bytes, size_t len)
{
    const resp_ctx_t *c = out->ctx;
    const uint8_t *p = bytes;
    while (len > 0u) {
        const size_t n = len > SVY_FRAME_PAYLOAD_MAX ? SVY_FRAME_PAYLOAD_MAX : len;
        const esp_err_t err = send_frame(SVY_FRAME_RESP_DATA, c->id, p, n);
        if (err != ESP_OK) {
            return err;
        }
        p += n;
        len -= n;
    }
    return ESP_OK;
}

static esp_err_t out_end(svy_api_out_t *out)
{
    const resp_ctx_t *c = out->ctx;
    return send_frame(SVY_FRAME_RESP_END, c->id, NULL, 0u);
}

static void send_status(void)
{
    static char buf[SVY_API_STATUS_JSON_MAX];
    svy_status_t st;
    svy_app_status(&st);
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    svy_api_status_json(&st, &j);
    if (!j.overflow) {
        (void)send_frame(SVY_FRAME_EVT_STATUS, 0u, buf, j.len);
    }
}

static void send_logs(void)
{
    size_t size;
    char *line;
    while ((line = xRingbufferReceive(s_logs, &size, 0)) != NULL) {
        (void)send_frame(SVY_FRAME_EVT_LOG, 0u, line, size);
        vRingbufferReturnItem(s_logs, line);
    }
}

/* ---- log hook ----------------------------------------------------------- */

static int log_hook(const char *fmt, va_list args)
{
    va_list copy;
    va_copy(copy, args);
    const int ret = s_prev_vprintf != NULL ? s_prev_vprintf(fmt, args) : 0;
    /* No buffers on the caller's stack: this runs in every task that logs,
     * including small system tasks (sys_evt, NimBLE host, esp_timer). The
     * static buffers are shared under s_line_lock, taken without waiting; on
     * contention the host copy of this piece is dropped (the console still
     * has it). */
    if (s_attached && s_logs != NULL && s_line_lock != NULL && !xPortInIsrContext() &&
        xSemaphoreTake(s_line_lock, 0) == pdTRUE) {
        int n = vsnprintf(s_piece, sizeof(s_piece), fmt, copy);
        if (n > (int)sizeof(s_piece) - 1) n = (int)sizeof(s_piece) - 1;
        for (int i = 0; i < n; ++i) {
            const char c = s_piece[i];
            if (c == '\n') {
                if (s_line_len > 0u) {
                    (void)xRingbufferSend(s_logs, s_line, s_line_len, 0);   /* full: dropped */
                }
                s_line_len = 0u;
            } else if (c != '\r' && s_line_len < sizeof(s_line)) {
                s_line[s_line_len++] = c;
            }
        }
        xSemaphoreGive(s_line_lock);
    }
    va_end(copy);
    return ret;
}

/* ---- task --------------------------------------------------------------- */

static void link_task(void *arg)
{
    (void)arg;
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    uint8_t chunk[256];
    uint32_t last_status = svy_uptime_ms();
    bool was_attached = false;
    while (true) {
        esp_task_wdt_reset();
        const int got = uart_read_bytes(LINK_UART, chunk, sizeof(chunk), pdMS_TO_TICKS(20));
        for (int i = 0; i < got; ++i) {
            svy_frame_t f;
            if (!svy_frame_push(&s_dec, chunk[i], &f)) {
                continue;
            }
            s_last_rx_ms = svy_uptime_ms();
            s_attached = true;
            svy_app_set_usb_state(true, s_dec.frames, s_dec.errors);
            if (f.type == SVY_FRAME_REQ) {
                resp_ctx_t ctx = {.id = f.id};
                svy_api_out_t out = {.head = out_head, .data = out_data, .end = out_end, .ctx = &ctx};
                svy_api_handle((const char *)f.payload, f.len, &out);
            }
        }

        const uint32_t now = svy_uptime_ms();
        s_attached = s_last_rx_ms != 0u && (uint32_t)(now - s_last_rx_ms) < ATTACH_MS;
        if (s_attached != was_attached) {
            was_attached = s_attached;
            ESP_LOGI(TAG, "host %s", s_attached ? "attached" : "detached");
        }
        svy_app_set_usb_state(s_attached, s_dec.frames, s_dec.errors);
        if (!s_attached) {
            /* Drop queued logs so a new host doesn't get stale ones first. */
            size_t size;
            void *item;
            while ((item = xRingbufferReceive(s_logs, &size, 0)) != NULL) {
                vRingbufferReturnItem(s_logs, item);
            }
            continue;
        }
        send_logs();
        if ((uint32_t)(now - last_status) >= STATUS_MS) {
            last_status = now;
            send_status();
        }
    }
}

esp_err_t svy_link_start(void)
{
    const uart_config_t cfg = {
        .baud_rate = CONFIG_SVY_LINK_BAUD,
        .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE,
        .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE,
        .source_clk = UART_SCLK_DEFAULT,
    };
    esp_err_t err = uart_driver_install(LINK_UART, RX_BUF_BYTES, TX_BUF_BYTES, 0, NULL, 0);
    if (err == ESP_OK) err = uart_param_config(LINK_UART, &cfg);
    if (err == ESP_OK) {
        err = uart_set_pin(LINK_UART, LINK_TX_GPIO, LINK_RX_GPIO, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE);
    }
    if (err != ESP_OK) {
        return err;
    }
    if (svy_api_init() != ESP_OK) {
        ESP_LOGE(TAG, "no memory for the AP page; live AP list over USB unavailable");
    }
    svy_frame_decoder_init(&s_dec, s_rx_buf, sizeof(s_rx_buf));
    s_logs = xRingbufferCreate(LOG_RING_BYTES, RINGBUF_TYPE_NOSPLIT);
    if (s_logs == NULL) {
        return ESP_ERR_NO_MEM;
    }
    s_line_lock = xSemaphoreCreateMutexStatic(&s_line_lock_buf);
    s_prev_vprintf = esp_log_set_vprintf(log_hook);
    if (xTaskCreate(link_task, "svy_link", TASK_STACK, NULL, TASK_PRIO, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "USB link on UART0 at %d baud", CONFIG_SVY_LINK_BAUD);
    return ESP_OK;
}

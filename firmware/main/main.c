/* SVY GPS + Wi-Fi survey payload: init order and the 1 Hz main loop only.
 * Logic lives in components/svy_*; see docs/architecture.md. */

#include "svy_app.h"
#include "svy_ble.h"
#include "svy_board.h"
#include "svy_button.h"
#include "svy_config.h"
#include "svy_crash.h"
#include "svy_gps_uart.h"
#include "svy_link.h"
#include "svy_radio.h"
#include "svy_scanner.h"
#include "svy_seal.h"
#include "svy_store.h"

#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led_strip.h"

static const char *TAG = "main";

#define TICK_MS 1000u
#define LOOP_MS 50u

static led_strip_handle_t s_led;

static void led_init(void)
{
    const led_strip_config_t strip = {
        .strip_gpio_num = SVY_BOARD_LED_GPIO,
        .max_leds = 1,
    };
    const led_strip_rmt_config_t rmt = {.resolution_hz = 10 * 1000 * 1000};
    if (led_strip_new_rmt_device(&strip, &rmt, &s_led) != ESP_OK) {
        s_led = NULL;   /* status LED is optional */
    }
}

/* Dim colours (it is a drone, not a beacon): green = recording with fix,
 * yellow = no fix, blue = no owner key, red = error/full, off = idle. The
 * colour blinks once per second so a frozen loop is visible. While Bluetooth
 * is on, the dark half of the blink is magenta instead. */
static void led_show(const svy_status_t *st, bool on)
{
    if (s_led == NULL) {
        return;
    }
    uint8_t r = 0, g = 0, b = 0;
    if (!on && st->ble_on) {
        r = 10;
        b = 10;
    } else if (on) {
        switch (st->rec_state) {
        case SVY_REC_STATE_RECORDING:
            if (st->gps.status == SVY_GPS_FIX) g = 12; else { r = 10; g = 8; }
            break;
        case SVY_REC_STATE_NO_KEY: b = 12; break;
        case SVY_REC_STATE_NO_TIME: r = 10; g = 8; break;
        case SVY_REC_STATE_FULL:
        case SVY_REC_STATE_ERROR: r = 14; break;
        default: break;
        }
    }
    led_strip_set_pixel(s_led, 0, r, g, b);
    led_strip_refresh(s_led);
}

static void log_status(const svy_status_t *st)
{
    static const char *const gps_names[] = {"not_present", "no_fix", "fix", "stale"};
    ESP_LOGI(TAG, "gps %s sats %u | scan %s ch %u sweeps %lu obs %lu | aps %lu | rec %d sess %lu recs %lu",
             gps_names[st->gps.status], (unsigned)st->gps.sats, st->scan.running ? "on" : "off",
             (unsigned)st->scan.channel, (unsigned long)st->scan.sweeps,
             (unsigned long)st->scan.sightings, (unsigned long)st->survey_aps, (int)st->rec_state,
             (unsigned long)st->rec_session, (unsigned long)st->rec_records);
}

void app_main(void)
{
    ESP_LOGI(TAG, "SVY survey payload %s", SVY_FW_VERSION);
    svy_crash_init();
    ESP_ERROR_CHECK(svy_config_init());
    ESP_ERROR_CHECK(svy_seal_init());
    /* A crypto mismatch would produce files no reader can open: refuse to
     * record (from any control path) rather than write garbage. */
    const bool seal_ok = svy_seal_selftest() == ESP_OK;
    if (!seal_ok) {
        ESP_LOGE(TAG, "seal self-test FAILED; recording disabled");
    }
    if (svy_store_mount() != ESP_OK) {
        ESP_LOGE(TAG, "storage unavailable; live view only");
    }
    if (svy_gps_uart_start() != ESP_OK) {
        ESP_LOGE(TAG, "GPS UART unavailable; scanning without positions");
    }
    ESP_ERROR_CHECK(svy_app_init());
    svy_app_set_recording_allowed(seal_ok);

    if (svy_link_start() != ESP_OK) {
        ESP_LOGE(TAG, "USB link unavailable; BLE only");
    }

    svy_config_t cfg;
    svy_config_get(&cfg);
    const esp_err_t radio = svy_radio_init();
    if (radio == ESP_OK) {
        svy_scanner_set_params(cfg.scan_active, cfg.dwell_ms, cfg.channel_mask);
        ESP_ERROR_CHECK(svy_scanner_start(svy_app_on_sighting));
    } else {
        ESP_LOGE(TAG, "Wi-Fi init failed (%s): no scanning", esp_err_to_name(radio));
    }
    /* Bluetooth stays off until the BOOT button is pressed: the radio
     * belongs to the scanner. */
    if (svy_ble_init() != ESP_OK) {
        ESP_LOGE(TAG, "BLE unavailable");
    }
    svy_button_t button;
    svy_button_init(&button);
    if (svy_board_button_init() != ESP_OK) {
        ESP_LOGE(TAG, "BOOT button unavailable; Bluetooth cannot be turned on");
    }

    if (cfg.autostart && radio == ESP_OK) {
        svy_app_scan(true);
        if (seal_ok) {
            svy_app_record(true);
        }
    }

    led_init();
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));

    uint32_t last_tick = svy_uptime_ms();
    bool blink = false;
    uint32_t ticks = 0u;
    while (true) {
        vTaskDelay(pdMS_TO_TICKS(LOOP_MS));
        esp_task_wdt_reset();
        if (svy_button_update(&button, svy_board_button_down())) {
            (void)svy_ble_set_enabled(!svy_ble_enabled());
        }
        svy_ble_process();
        const uint32_t now = svy_uptime_ms();

        if ((uint32_t)(now - last_tick) < TICK_MS) {
            continue;
        }
        last_tick += TICK_MS;
        svy_app_tick();
        svy_status_t st;
        svy_app_status(&st);
        svy_ble_notify_status(&st);
        blink = !blink;
        led_show(&st, blink);
        if (++ticks % 10u == 0u) {
            log_status(&st);
        }
    }
}

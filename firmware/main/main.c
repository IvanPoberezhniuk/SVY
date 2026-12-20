/* SVY GPS + Wi-Fi survey payload: init order and the 1 Hz main loop only.
 * Logic lives in components/svy_*; see docs/architecture.md. */

#include "svy_app.h"
#include "svy_ble.h"
#include "svy_board.h"
#include "svy_button.h"
#include "svy_config.h"
#include "svy_crash.h"
#include "svy_gps_uart.h"
#include "svy_led.h"
#include "svy_link.h"
#include "svy_radio.h"
#include "svy_scanner.h"
#include "svy_seal.h"
#include "svy_store.h"

#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const char *TAG = "main";

#define TICK_MS 1000u
#define LOOP_MS 50u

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
        svy_scanner_set_params(cfg.scan_active, cfg.dwell_ms, cfg.channel_mask, cfg.adaptive);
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
        (void)svy_app_scan(true);
        if (seal_ok) {
            (void)svy_app_record(true);
        }
    }

    svy_led_init();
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
        svy_led_show(&st, blink);
        if (++ticks % 10u == 0u) {
            svy_app_log_status(&st);
        }
    }
}

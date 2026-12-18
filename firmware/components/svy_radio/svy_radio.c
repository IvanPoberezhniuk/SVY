#include "svy_radio.h"

#include "esp_event.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

#include <stdio.h>

static const char *TAG = "radio";

static SemaphoreHandle_t s_lock;
static bool s_up;

esp_err_t svy_radio_init(void)
{
    s_lock = xSemaphoreCreateMutex();
    if (s_lock == NULL) {
        return ESP_ERR_NO_MEM;
    }
    /* Every failure is returned, not asserted: main keeps the payload up
     * without scanning (USB/BLE still work) instead of boot-looping. */
    esp_err_t err = esp_netif_init();
    if (err != ESP_OK) {
        return err;
    }
    err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
        return err;
    }
    if (esp_netif_create_default_wifi_sta() == NULL) {
        return ESP_ERR_NO_MEM;
    }

    const wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    err = esp_wifi_init(&init);
    if (err != ESP_OK) {
        return err;
    }
    /* Nothing to persist: never store Wi-Fi credentials in the driver's NVS. */
    err = esp_wifi_set_storage(WIFI_STORAGE_RAM);
    /* World-safe regdomain: channels 1-13, passive on 12-13. */
    const wifi_country_t country = {.cc = "01", .schan = 1, .nchan = 13,
                                    .policy = WIFI_COUNTRY_POLICY_MANUAL};
    if (err == ESP_OK) err = esp_wifi_set_country(&country);
    if (err == ESP_OK) err = esp_wifi_set_mode(WIFI_MODE_STA);
    if (err == ESP_OK) err = esp_wifi_start();
    s_up = err == ESP_OK;
    if (s_up) {
        ESP_LOGI(TAG, "Wi-Fi up, STA scan-only (no network served or joined)");
    }
    return err;
}

bool svy_radio_up(void)
{
    return s_up;
}

void svy_radio_device_name(char *out, size_t size)
{
    uint8_t mac[6] = {0};
    (void)esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP);   /* same suffix as the old SoftAP SSID */
    snprintf(out, size, "SVY-%02X%02X", mac[4], mac[5]);
}

void svy_radio_lock(void)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
}

void svy_radio_unlock(void)
{
    xSemaphoreGive(s_lock);
}

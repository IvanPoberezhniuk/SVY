#include "svy_config.h"

#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "sdkconfig.h"

#include <string.h>

static const char *TAG = "config";
static const char *NS = "svy";

static SemaphoreHandle_t s_lock;
static svy_config_t s_cfg;

void svy_config_defaults(svy_config_t *cfg)
{
    memset(cfg, 0, sizeof(*cfg));
    cfg->scan_active = false;
    cfg->dwell_ms = SVY_CFG_DWELL_DEFAULT_MS;
    cfg->channel_mask = SVY_CFG_CHANNEL_MASK_ALL;
    cfg->adaptive = false;   /* until the bench shows it is better (svy.py scan-test) */
    cfg->autostart = true;
    cfg->ble_passkey = (uint32_t)CONFIG_SVY_BLE_DEFAULT_PASSKEY;
}

bool svy_config_validate(const svy_config_t *cfg)
{
    return cfg->dwell_ms >= SVY_CFG_DWELL_MIN_MS && cfg->dwell_ms <= SVY_CFG_DWELL_MAX_MS &&
           (cfg->channel_mask & SVY_CFG_CHANNEL_MASK_ALL) != 0u &&
           (cfg->channel_mask & (uint16_t)~SVY_CFG_CHANNEL_MASK_ALL) == 0u &&
           cfg->ble_passkey <= SVY_CFG_PASSKEY_MAX;
}

static void load(nvs_handle_t h, svy_config_t *cfg)
{
    uint8_t u8;
    uint16_t u16;
    uint32_t u32;
    if (nvs_get_u8(h, "scan_act", &u8) == ESP_OK) cfg->scan_active = u8 != 0u;
    if (nvs_get_u16(h, "dwell", &u16) == ESP_OK) cfg->dwell_ms = u16;
    if (nvs_get_u16(h, "ch_mask", &u16) == ESP_OK) cfg->channel_mask = u16;
    if (nvs_get_u8(h, "adaptive", &u8) == ESP_OK) cfg->adaptive = u8 != 0u;
    if (nvs_get_u8(h, "autostart", &u8) == ESP_OK) cfg->autostart = u8 != 0u;
    if (nvs_get_u32(h, "passkey", &u32) == ESP_OK) cfg->ble_passkey = u32;
}

esp_err_t svy_config_init(void)
{
    s_lock = xSemaphoreCreateMutex();
    if (s_lock == NULL) {
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        /* Layout from another firmware: start clean (loses config + key). */
        ESP_LOGW(TAG, "NVS incompatible (%s), erasing", esp_err_to_name(err));
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    if (err != ESP_OK) {
        return err;
    }
    svy_config_defaults(&s_cfg);
    nvs_handle_t h;
    if (nvs_open(NS, NVS_READONLY, &h) == ESP_OK) {
        load(h, &s_cfg);
        nvs_close(h);
    }
    if (!svy_config_validate(&s_cfg)) {
        ESP_LOGW(TAG, "stored config invalid, using defaults");
        svy_config_defaults(&s_cfg);
    }
    return ESP_OK;
}

void svy_config_get(svy_config_t *out)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    *out = s_cfg;
    xSemaphoreGive(s_lock);
}

esp_err_t svy_config_set(const svy_config_t *cfg)
{
    if (!svy_config_validate(cfg)) {
        return ESP_ERR_INVALID_ARG;
    }
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    /* Keys of the removed SoftAP (ap_ssid, ap_pass, ap_ch, ap_on, home) may
     * remain from older firmware; erase them so no Wi-Fi password lingers. */
    static const char *const old_keys[] = {"ap_ssid", "ap_pass", "ap_ch", "ap_on", "home"};
    for (size_t i = 0u; i < sizeof(old_keys) / sizeof(old_keys[0]); ++i) {
        (void)nvs_erase_key(h, old_keys[i]);
    }
    if (err == ESP_OK) err = nvs_set_u8(h, "scan_act", cfg->scan_active ? 1u : 0u);
    if (err == ESP_OK) err = nvs_set_u16(h, "dwell", cfg->dwell_ms);
    if (err == ESP_OK) err = nvs_set_u16(h, "ch_mask", cfg->channel_mask);
    if (err == ESP_OK) err = nvs_set_u8(h, "adaptive", cfg->adaptive ? 1u : 0u);
    if (err == ESP_OK) err = nvs_set_u8(h, "autostart", cfg->autostart ? 1u : 0u);
    if (err == ESP_OK) err = nvs_set_u32(h, "passkey", cfg->ble_passkey);
    if (err == ESP_OK) err = nvs_commit(h);
    nvs_close(h);
    if (err == ESP_OK) {
        xSemaphoreTake(s_lock, portMAX_DELAY);
        s_cfg = *cfg;
        xSemaphoreGive(s_lock);
    }
    return err;
}

esp_err_t svy_config_get_owner_pub(uint8_t pub[SVY_CFG_OWNER_PUB_LEN])
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READONLY, &h);
    if (err != ESP_OK) {
        return err == ESP_ERR_NVS_NOT_FOUND ? ESP_ERR_NOT_FOUND : err;
    }
    size_t len = SVY_CFG_OWNER_PUB_LEN;
    err = nvs_get_blob(h, "owner_pub", pub, &len);
    nvs_close(h);
    if (err == ESP_ERR_NVS_NOT_FOUND) {
        return ESP_ERR_NOT_FOUND;
    }
    return err == ESP_OK && len == SVY_CFG_OWNER_PUB_LEN ? ESP_OK : ESP_ERR_INVALID_SIZE;
}

esp_err_t svy_config_set_owner_pub(const uint8_t pub[SVY_CFG_OWNER_PUB_LEN])
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    err = nvs_set_blob(h, "owner_pub", pub, SVY_CFG_OWNER_PUB_LEN);
    if (err == ESP_OK) err = nvs_commit(h);
    nvs_close(h);
    return err;
}

/* The stored counter, or 1 when there is none yet. */
static esp_err_t read_session_counter(nvs_handle_t h, uint32_t *next)
{
    const esp_err_t err = nvs_get_u32(h, "next_sess", next);
    if (err == ESP_ERR_NVS_NOT_FOUND) {
        *next = 1u;
        return ESP_OK;
    }
    return err;
}

esp_err_t svy_config_next_session_id(uint32_t *id)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    uint32_t next = 0u;
    err = read_session_counter(h, &next);
    if (err == ESP_OK) err = nvs_set_u32(h, "next_sess", next + 1u);
    if (err == ESP_OK) err = nvs_commit(h);
    nvs_close(h);
    if (err == ESP_OK) {
        *id = next;
    }
    return err;
}

esp_err_t svy_config_ensure_session_floor(uint32_t floor)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open(NS, NVS_READWRITE, &h);
    if (err != ESP_OK) {
        return err;
    }
    uint32_t next = 0u;
    err = read_session_counter(h, &next);
    if (err == ESP_OK && next < floor) {
        ESP_LOGW(TAG, "session counter %lu below files on storage; raised to %lu",
                 (unsigned long)next, (unsigned long)floor);
        err = nvs_set_u32(h, "next_sess", floor);
        if (err == ESP_OK) err = nvs_commit(h);
    }
    nvs_close(h);
    return err;
}

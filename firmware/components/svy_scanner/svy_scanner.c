#include "svy_scanner.h"

#include "svy_board.h"
#include "svy_gps_uart.h"
#include "svy_radio.h"

#include "esp_event.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#include <string.h>

static const char *TAG = "scanner";

#define SCAN_DONE_BIT      BIT0
#define SCAN_TASK_STACK    6144
#define SCAN_TASK_PRIO     5
#define SCAN_RETRY_MS      500u
#define SCAN_TIMEOUT_EXTRA 500u

static svy_scanner_sink_t s_sink;
static EventGroupHandle_t s_events;
/* params + stats. A static spinlock: usable before svy_scanner_start (main
 * sets params first) and even if the scanner never starts (Wi-Fi failed). */
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static TaskHandle_t s_task;
static svy_scanner_stats_t s_stats;
static uint16_t s_dwell_ms = 120u;
static uint16_t s_mask = 0x3FFEu;
static wifi_ap_record_t s_aps[SVY_SCANNER_MAX_APS];   /* scanner task only */

static void on_scan_done(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    (void)base;
    (void)id;
    (void)data;
    xEventGroupSetBits(s_events, SCAN_DONE_BIT);
}

static uint8_t map_auth(wifi_auth_mode_t m)
{
    switch (m) {
    case WIFI_AUTH_OPEN: return SVY_AUTH_OPEN;
    case WIFI_AUTH_WEP: return SVY_AUTH_WEP;
    case WIFI_AUTH_WPA_PSK: return SVY_AUTH_WPA_PSK;
    case WIFI_AUTH_WPA2_PSK: return SVY_AUTH_WPA2_PSK;
    case WIFI_AUTH_WPA_WPA2_PSK: return SVY_AUTH_WPA_WPA2_PSK;
    case WIFI_AUTH_WPA2_ENTERPRISE: return SVY_AUTH_WPA2_ENT;
    case WIFI_AUTH_WPA3_PSK: return SVY_AUTH_WPA3_PSK;
    case WIFI_AUTH_WPA2_WPA3_PSK: return SVY_AUTH_WPA2_WPA3_PSK;
    case WIFI_AUTH_WAPI_PSK: return SVY_AUTH_WAPI_PSK;
    case WIFI_AUTH_OWE: return SVY_AUTH_OWE;
    case WIFI_AUTH_WPA3_ENT_192:
    case WIFI_AUTH_WPA3_ENTERPRISE: return SVY_AUTH_WPA3_ENT;
    case WIFI_AUTH_WPA2_WPA3_ENTERPRISE: return SVY_AUTH_WPA2_WPA3_ENT;
    case WIFI_AUTH_WPA_ENTERPRISE: return SVY_AUTH_WPA_ENT;
    case WIFI_AUTH_DPP: return SVY_AUTH_DPP;
    default: return SVY_AUTH_OTHER;
    }
}

static uint8_t map_cipher(wifi_cipher_type_t c)
{
    switch (c) {
    case WIFI_CIPHER_TYPE_NONE: return SVY_CIPHER_NONE;
    case WIFI_CIPHER_TYPE_WEP40: return SVY_CIPHER_WEP40;
    case WIFI_CIPHER_TYPE_WEP104: return SVY_CIPHER_WEP104;
    case WIFI_CIPHER_TYPE_TKIP: return SVY_CIPHER_TKIP;
    case WIFI_CIPHER_TYPE_CCMP: return SVY_CIPHER_CCMP;
    case WIFI_CIPHER_TYPE_TKIP_CCMP: return SVY_CIPHER_TKIP_CCMP;
    case WIFI_CIPHER_TYPE_AES_CMAC128: return SVY_CIPHER_AES_CMAC128;
    case WIFI_CIPHER_TYPE_SMS4: return SVY_CIPHER_SMS4;
    case WIFI_CIPHER_TYPE_GCMP: return SVY_CIPHER_GCMP;
    case WIFI_CIPHER_TYPE_GCMP256: return SVY_CIPHER_GCMP256;
    case WIFI_CIPHER_TYPE_AES_GMAC128: return SVY_CIPHER_AES_GMAC128;
    case WIFI_CIPHER_TYPE_AES_GMAC256: return SVY_CIPHER_AES_GMAC256;
    default: return SVY_CIPHER_UNKNOWN;
    }
}

static void to_record(const wifi_ap_record_t *ap, uint32_t t_ms, const svy_position_t *pos,
                      bool pos_ok, bool time_ok, uint32_t unix_s, uint16_t unix_ms, bool active,
                      svy_record_t *rec)
{
    memset(rec, 0, sizeof(*rec));
    rec->type = SVY_REC_OBS;
    rec->channel = ap->primary;
    rec->rssi = ap->rssi;
    rec->auth = map_auth(ap->authmode);
    rec->cipher = (uint8_t)((map_cipher(ap->group_cipher) << 4) | map_cipher(ap->pairwise_cipher));
    rec->phy = (uint8_t)((ap->phy_11b ? SVY_PHY_11B : 0u) | (ap->phy_11g ? SVY_PHY_11G : 0u) |
                         (ap->phy_11n ? SVY_PHY_11N : 0u) | (ap->phy_lr ? SVY_PHY_LR : 0u) |
                         (ap->phy_11ax ? SVY_PHY_11AX : 0u) | (ap->wps ? SVY_PHY_WPS : 0u) |
                         (ap->phy_11a ? SVY_PHY_11A : 0u) | (ap->phy_11ac ? SVY_PHY_11AC : 0u));
    rec->second = ap->second == WIFI_SECOND_CHAN_ABOVE ? 1u :
                  ap->second == WIFI_SECOND_CHAN_BELOW ? 2u : 0u;
    memcpy(rec->bssid, ap->bssid, 6u);
    /* ssid is NUL-terminated by IDF; a 32-byte SSID fills ssid[0..31]. */
    rec->ssid_len = (uint8_t)strnlen((const char *)ap->ssid, SVY_SSID_MAX);
    memcpy(rec->ssid, ap->ssid, rec->ssid_len);
    if (rec->ssid_len == 0u) {
        rec->flags |= SVY_REC_F_HIDDEN_SSID;
    }
    if (active) {
        rec->flags |= SVY_REC_F_ACTIVE_SCAN;
    }
    rec->uptime_ms = t_ms;
    if (time_ok) {
        rec->flags |= SVY_REC_F_TIME_VALID;
        rec->unix_s = unix_s;
        rec->ms = unix_ms;
    }
    /* Without a fix the position fields stay zero; POS_VALID is the only
     * thing a reader may trust. */
    if (pos_ok) {
        rec->flags |= (uint8_t)(pos->flags & (SVY_REC_F_POS_VALID | SVY_REC_F_POS_INTERP));
        rec->lat_e7 = pos->lat_e7;
        rec->lon_e7 = pos->lon_e7;
        rec->alt_dm = pos->alt_dm;
        rec->hdop_centi = pos->hdop_centi;
        rec->speed_dkmh = pos->speed_dkmh;
        rec->course_cdeg = pos->course_cdeg;
        rec->sats = pos->sats;
    } else {
        rec->hdop_centi = 0xFFFFu;
    }
}

static uint8_t next_channel(uint8_t current, uint16_t mask)
{
    for (uint8_t i = 1u; i <= 13u; ++i) {
        const uint8_t ch = (uint8_t)(((current + i - 1u) % 13u) + 1u);
        if ((mask & (1u << ch)) != 0u) {
            return ch;
        }
    }
    return 1u;
}

static uint8_t first_channel(uint16_t mask)
{
    return next_channel(13u, mask);
}

static void scanner_task(void *arg)
{
    (void)arg;
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    uint8_t channel = 0u;
    uint32_t sweep_start = svy_uptime_ms();
    while (true) {
        esp_task_wdt_reset();
        taskENTER_CRITICAL(&s_lock);
        const bool running = s_stats.running;
        const bool active = s_stats.active;
        const uint16_t dwell = s_dwell_ms;
        const uint16_t mask = s_mask;
        taskEXIT_CRITICAL(&s_lock);
        if (!running) {
            ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(500));
            channel = 0u;
            continue;
        }
        channel = channel == 0u ? first_channel(mask) : next_channel(channel, mask);
        if (channel == first_channel(mask)) {
            sweep_start = svy_uptime_ms();
        }

        wifi_scan_config_t cfg = {
            .channel = channel,
            .show_hidden = true,
            .scan_type = active ? WIFI_SCAN_TYPE_ACTIVE : WIFI_SCAN_TYPE_PASSIVE,
        };
        if (active) {
            cfg.scan_time.active.min = dwell / 2u;
            cfg.scan_time.active.max = dwell;
        } else {
            cfg.scan_time.passive = dwell;
        }

        svy_radio_lock();
        xEventGroupClearBits(s_events, SCAN_DONE_BIT);
        const uint32_t t0 = svy_uptime_ms();
        esp_err_t err = esp_wifi_scan_start(&cfg, false);
        uint16_t found = 0u;
        uint16_t total = 0u;
        if (err == ESP_OK) {
            const EventBits_t bits = xEventGroupWaitBits(
                s_events, SCAN_DONE_BIT, pdTRUE, pdFALSE,
                pdMS_TO_TICKS(dwell + SCAN_TIMEOUT_EXTRA));
            if ((bits & SCAN_DONE_BIT) == 0u) {
                (void)esp_wifi_scan_stop();
                err = ESP_ERR_TIMEOUT;
            } else {
                (void)esp_wifi_scan_get_ap_num(&total);
                found = SVY_SCANNER_MAX_APS;
                if (esp_wifi_scan_get_ap_records(&found, s_aps) != ESP_OK) {
                    found = 0u;
                }
            }
        }
        svy_radio_unlock();

        if (err != ESP_OK) {
            taskENTER_CRITICAL(&s_lock);
            s_stats.errors++;
            s_stats.channel = channel;
            taskEXIT_CRITICAL(&s_lock);
            ESP_LOGW(TAG, "ch %u scan: %s", (unsigned)channel, esp_err_to_name(err));
            vTaskDelay(pdMS_TO_TICKS(SCAN_RETRY_MS));
            continue;
        }

        /* Mid-dwell is the best single estimate of when each beacon was
         * heard; at 15 m/s the timing error is under +-1 m. */
        const uint32_t t_mid = t0 + dwell / 2u;
        svy_position_t pos;
        const bool pos_ok = svy_gps_get_position_at(t_mid, &pos);
        uint32_t unix_s = 0u;
        uint16_t unix_ms = 0u;
        const bool time_ok = svy_gps_get_unix_at(t_mid, &unix_s, &unix_ms);
        for (uint16_t i = 0u; i < found; ++i) {
            svy_record_t rec;
            to_record(&s_aps[i], t_mid, &pos, pos_ok, time_ok, unix_s, unix_ms, active, &rec);
            s_sink(&rec);
        }

        const bool sweep_end = next_channel(channel, mask) == first_channel(mask);
        taskENTER_CRITICAL(&s_lock);
        s_stats.channel = channel;
        s_stats.sightings += found;
        if (total > found) {
            s_stats.overflow += (uint32_t)(total - found);
        }
        if (sweep_end) {
            s_stats.sweeps++;
            s_stats.last_sweep_ms = svy_uptime_ms() - sweep_start;
        }
        taskEXIT_CRITICAL(&s_lock);

        /* Straight to the next channel: no network of our own to serve. */
        taskYIELD();
    }
}

esp_err_t svy_scanner_start(svy_scanner_sink_t sink)
{
    s_sink = sink;
    s_events = xEventGroupCreate();
    if (s_events == NULL) {
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_SCAN_DONE, on_scan_done, NULL);
    if (err != ESP_OK) {
        return err;
    }
    if (xTaskCreate(scanner_task, "scanner", SCAN_TASK_STACK, NULL, SCAN_TASK_PRIO, &s_task) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}

void svy_scanner_set_running(bool run)
{
    taskENTER_CRITICAL(&s_lock);
    s_stats.running = run;
    taskEXIT_CRITICAL(&s_lock);
    if (run && s_task != NULL) {
        xTaskNotifyGive(s_task);
    }
}

void svy_scanner_set_params(bool active, uint16_t dwell_ms, uint16_t channel_mask)
{
    taskENTER_CRITICAL(&s_lock);
    s_stats.active = active;
    s_dwell_ms = dwell_ms;
    s_mask = channel_mask;
    taskEXIT_CRITICAL(&s_lock);
}

void svy_scanner_get_stats(svy_scanner_stats_t *out)
{
    taskENTER_CRITICAL(&s_lock);
    *out = s_stats;
    taskEXIT_CRITICAL(&s_lock);
}

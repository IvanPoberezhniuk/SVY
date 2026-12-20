#include "svy_scanner.h"

#include "svy_board.h"
#include "svy_config.h"
#include "svy_scan_sched.h"
#include "svy_scan_util.h"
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
#define SCAN_STOP_WAIT_MS  100u          /* late SCAN_DONE after a stop */

static svy_scanner_sink_t s_sink;
static EventGroupHandle_t s_events;
/* params + stats. A static spinlock: usable before svy_scanner_start (main
 * sets params first) and even if the scanner never starts (Wi-Fi failed). */
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static TaskHandle_t s_task;
static svy_scanner_stats_t s_stats;
static uint16_t s_dwell_ms = SVY_CFG_DWELL_DEFAULT_MS;
static uint16_t s_mask = SVY_CFG_CHANNEL_MASK_ALL;
static bool s_adaptive;
static svy_scan_sched_t s_sched;        /* scanner task only */
static wifi_ap_record_t s_aps[SVY_SCANNER_MAX_APS];   /* scanner task only */
/* Results of the previous channel, waiting for a GPS fix newer than their
 * mid-dwell time (scanner task only). */
static svy_record_t s_pending[SVY_SCANNER_MAX_APS];
static uint16_t s_pending_n;
static uint32_t s_pending_t_mid;
static volatile uint32_t s_done_status;  /* wifi_event_sta_scan_done_t.status, 0 = ok */

static void on_scan_done(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    (void)base;
    (void)id;
    const wifi_event_sta_scan_done_t *ev = data;
    s_done_status = ev != NULL ? ev->status : 1u;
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

/* Position and time are stamped later (svy_scan_apply_fix) once a GPS fix
 * newer than the mid-dwell instant has arrived. */
static void to_record(const wifi_ap_record_t *ap, uint32_t t_ms, bool active, svy_record_t *rec)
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
    rec->second = ap->second == WIFI_SECOND_CHAN_ABOVE ? SVY_SECOND_ABOVE :
                  ap->second == WIFI_SECOND_CHAN_BELOW ? SVY_SECOND_BELOW : SVY_SECOND_NONE;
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
    rec->hdop_centi = SVY_DOP_NONE;
}

/* Stamps the pending batch and hands it to the sink. Called one channel
 * later (>= one dwell after its mid-dwell time), so the GPS ring usually
 * holds a fix on both sides of t_mid and the position is interpolated
 * instead of held from the last fix: at 15 m/s and 10 Hz that is the
 * difference between <= ~1.5 m and ~0.1 m of timing error. */
static void emit_pending(void)
{
    if (s_pending_n == 0u) {
        return;
    }
    svy_position_t pos;
    const bool pos_ok = svy_gps_get_position_at(s_pending_t_mid, &pos);
    uint32_t unix_s = 0u;
    uint16_t unix_ms = 0u;
    const bool time_ok = svy_gps_get_unix_at(s_pending_t_mid, &unix_s, &unix_ms);
    for (uint16_t i = 0u; i < s_pending_n; ++i) {
        svy_scan_apply_fix(&s_pending[i], &pos, pos_ok, time_ok, unix_s, unix_ms);
        s_sink(&s_pending[i]);
    }
    s_pending_n = 0u;
}

static void scanner_task(void *arg)
{
    (void)arg;
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    svy_scan_sched_init(&s_sched, SVY_CFG_CHANNEL_MASK_ALL);
    uint32_t sweep_start = svy_uptime_ms();
    while (true) {
        esp_task_wdt_reset();
        taskENTER_CRITICAL(&s_lock);
        const bool running = s_stats.running;
        const bool active = s_stats.active;
        const uint16_t dwell = s_dwell_ms;
        const uint16_t mask = s_mask;
        const bool adaptive = s_adaptive;
        taskEXIT_CRITICAL(&s_lock);
        if (!running) {
            emit_pending();
            ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(500));
            svy_scan_sched_restart(&s_sched);
            continue;
        }
        if (mask != s_sched.mask) {
            svy_scan_sched_init(&s_sched, mask);
        }
        if (svy_scan_sched_sweep_start(&s_sched)) {
            sweep_start = svy_uptime_ms();
        }
        const uint8_t channel = svy_scan_sched_next(&s_sched, adaptive);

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
                /* Consume a SCAN_DONE the stop may still post, so it cannot
                 * complete the next channel's wait early; free any list. */
                (void)xEventGroupWaitBits(s_events, SCAN_DONE_BIT, pdTRUE, pdFALSE,
                                          pdMS_TO_TICKS(SCAN_STOP_WAIT_MS));
                (void)esp_wifi_clear_ap_list();
                err = ESP_ERR_TIMEOUT;
            } else if (s_done_status != 0u) {
                (void)esp_wifi_clear_ap_list();
                err = ESP_FAIL;
            } else {
                (void)esp_wifi_scan_get_ap_num(&total);
                found = SVY_SCANNER_MAX_APS;
                if (esp_wifi_scan_get_ap_records(&found, s_aps) != ESP_OK) {
                    found = 0u;
                    (void)esp_wifi_clear_ap_list();
                }
            }
        }
        svy_radio_unlock();

        if (err != ESP_OK) {
            const bool sweep_done = svy_scan_sched_visited(&s_sched, channel, false, 0u);
            taskENTER_CRITICAL(&s_lock);
            s_stats.errors++;
            if (sweep_done) {
                s_stats.sweeps++;
                s_stats.last_sweep_ms = svy_uptime_ms() - sweep_start;
            }
            s_stats.channel = channel;
            taskEXIT_CRITICAL(&s_lock);
            ESP_LOGW(TAG, "ch %u scan: %s", (unsigned)channel, esp_err_to_name(err));
            vTaskDelay(pdMS_TO_TICKS(SCAN_RETRY_MS));
            emit_pending();
            continue;
        }

        /* Mid-dwell is the best single estimate of when each beacon was
         * heard (a beacon lands anywhere in the dwell: +-dwell/2, i.e.
         * +-0.9 m at 15 m/s for 120 ms). */
        emit_pending();
        s_pending_t_mid = t0 + dwell / 2u;
        uint16_t own = 0u;                /* not those leaking in from a neighbour channel */
        for (uint16_t i = 0u; i < found; ++i) {
            to_record(&s_aps[i], s_pending_t_mid, active, &s_pending[i]);
            if (s_aps[i].primary == channel) {
                own++;
            }
        }
        s_pending_n = found;

        const bool sweep_end = svy_scan_sched_visited(&s_sched, channel, true, own);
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

esp_err_t svy_scanner_set_running(bool run)
{
    if (run && s_task == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    taskENTER_CRITICAL(&s_lock);
    s_stats.running = run;
    taskEXIT_CRITICAL(&s_lock);
    if (run) {
        xTaskNotifyGive(s_task);
    }
    return ESP_OK;
}

void svy_scanner_set_params(bool active, uint16_t dwell_ms, uint16_t channel_mask, bool adaptive)
{
    taskENTER_CRITICAL(&s_lock);
    s_stats.active = active;
    s_dwell_ms = dwell_ms;
    s_mask = channel_mask;
    s_adaptive = adaptive;
    taskEXIT_CRITICAL(&s_lock);
}

void svy_scanner_get_stats(svy_scanner_stats_t *out)
{
    taskENTER_CRITICAL(&s_lock);
    *out = s_stats;
    taskEXIT_CRITICAL(&s_lock);
}

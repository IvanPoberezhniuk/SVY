#include "svy_ble.h"

#include "svy_ble_status.h"
#include "svy_board.h"
#include "svy_config.h"
#include "svy_radio.h"
#include "svy_store.h"

#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

#include <string.h>

void ble_store_config_init(void);

static const char *TAG = "ble";

/* 5f6d000X-8a3c-4b8e-9b6e-2f1c7d5a9e10, little-endian byte order. */
#define SVY_UUID(x) BLE_UUID128_INIT(0x10, 0x9e, 0x5a, 0x7d, 0x1c, 0x2f, 0x6e, 0x9b, \
                                     0x8e, 0x4b, 0x3c, 0x8a, (x), 0x00, 0x6d, 0x5f)
static const ble_uuid128_t s_svc_uuid = SVY_UUID(0x01);
static const ble_uuid128_t s_status_uuid = SVY_UUID(0x02);
static const ble_uuid128_t s_control_uuid = SVY_UUID(0x03);
static const ble_uuid128_t s_feed_uuid = SVY_UUID(0x04);

#define ADV_ITVL_UNITS 1600u          /* 1600 x 0.625 ms = 1 s: leaves airtime for scanning */
#define FEED_PER_CALL  3u             /* APs per svy_ble_process (50 ms): <= 60 notifications/s */
#define IDLE_OFF_MS    (3u * 60u * 1000u)  /* no connection for 3 min -> Bluetooth off */

static uint16_t s_status_handle;
static uint16_t s_feed_handle;
static volatile uint16_t s_conn = BLE_HS_CONN_HANDLE_NONE;
static volatile bool s_subscribed;  /* written by the NimBLE host task */
static volatile bool s_feed_on;
static volatile bool s_feed_reset;    /* (re)subscribed: send the whole table */
static uint32_t s_feed_since;         /* survey seq of the last AP sent */
static volatile uint16_t s_mtu = BLE_ATT_MTU_DFLT;
static uint8_t s_own_addr_type;
/* Written by the main task, read by the NimBLE host task. */
static portMUX_TYPE s_status_lock = portMUX_INITIALIZER_UNLOCKED;
static uint8_t s_status[SVY_BLE_STATUS_LEN];
static QueueHandle_t s_ops;
static char s_name[33];
static bool s_on;                     /* main task only */
static volatile bool s_stopping;      /* suppress re-advertising during stop */
static volatile uint32_t s_idle_since; /* uptime when the last connection ended */

static void advertise(void);

/* No connection: nothing subscribed, default MTU. */
static void reset_conn_state(void)
{
    s_conn = BLE_HS_CONN_HANDLE_NONE;
    s_subscribed = false;
    s_feed_on = false;
    s_mtu = BLE_ATT_MTU_DFLT;
}

static int status_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    (void)conn;
    (void)attr;
    (void)arg;
    if (ctxt->op != BLE_GATT_ACCESS_OP_READ_CHR) {
        return BLE_ATT_ERR_UNLIKELY;
    }
    uint8_t status[SVY_BLE_STATUS_LEN];
    taskENTER_CRITICAL(&s_status_lock);
    memcpy(status, s_status, sizeof(status));
    taskEXIT_CRITICAL(&s_status_lock);
    return os_mbuf_append(ctxt->om, status, sizeof(status)) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

static int control_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    (void)conn;
    (void)attr;
    (void)arg;
    if (ctxt->op != BLE_GATT_ACCESS_OP_WRITE_CHR) {
        return BLE_ATT_ERR_UNLIKELY;
    }
    uint8_t buf[2] = {0};
    uint16_t len = 0u;
    if (ble_hs_mbuf_to_flat(ctxt->om, buf, sizeof(buf), &len) != 0 || len < 1u) {
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    }
    const uint8_t op = buf[0];
    if (!svy_ble_op_valid(op)) {
        return 0x80;                  /* application error: unknown opcode */
    }
    if (xQueueSend(s_ops, &op, 0) != pdTRUE) {
        return BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    return 0;
}

static int feed_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg)
{
    (void)conn;
    (void)attr;
    (void)arg;
    /* Reading returns nothing: the feed is notifications only. */
    return ctxt->op == BLE_GATT_ACCESS_OP_READ_CHR ? 0 : BLE_ATT_ERR_UNLIKELY;
}

static const struct ble_gatt_svc_def s_services[] = {
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &s_svc_uuid.u,
        .characteristics = (struct ble_gatt_chr_def[]){
            {
                .uuid = &s_status_uuid.u,
                .access_cb = status_access,
                .val_handle = &s_status_handle,
                .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_READ_ENC | BLE_GATT_CHR_F_READ_AUTHEN |
                         BLE_GATT_CHR_F_NOTIFY,
            },
            {
                .uuid = &s_control_uuid.u,
                .access_cb = control_access,
                .flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_WRITE_ENC | BLE_GATT_CHR_F_WRITE_AUTHEN,
            },
            {
                /* Notify-only; the CCCD write needs an encrypted link too. */
                .uuid = &s_feed_uuid.u,
                .access_cb = feed_access,
                .val_handle = &s_feed_handle,
                .flags = BLE_GATT_CHR_F_NOTIFY | BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_READ_ENC |
                         BLE_GATT_CHR_F_READ_AUTHEN,
            },
            {0},
        },
    },
    {0},
};

static bool link_is_secure(uint16_t conn)
{
    struct ble_gap_conn_desc desc;
    return ble_gap_conn_find(conn, &desc) == 0 && desc.sec_state.encrypted &&
           desc.sec_state.authenticated;
}

static int gap_event(struct ble_gap_event *event, void *arg)
{
    (void)arg;
    switch (event->type) {
    case BLE_GAP_EVENT_CONNECT:
        if (event->connect.status == 0 && !s_stopping) {
            s_conn = event->connect.conn_handle;
            svy_app_set_ble_state(true, true);
            /* Ask for security right away; the phone shows the passkey prompt. */
            (void)ble_gap_security_initiate(s_conn);
        } else if (!s_stopping) {
            advertise();
        }
        return 0;
    case BLE_GAP_EVENT_DISCONNECT:
        /* Time first: the main task turns Bluetooth off when it sees no
         * connection together with an old s_idle_since. */
        s_idle_since = svy_uptime_ms();
        reset_conn_state();
        if (!s_stopping) {
            svy_app_set_ble_state(true, false);
            advertise();
        }
        return 0;
    case BLE_GAP_EVENT_ADV_COMPLETE:
        if (!s_stopping) {
            advertise();
        }
        return 0;
    case BLE_GAP_EVENT_SUBSCRIBE:
        if (event->subscribe.attr_handle == s_status_handle) {
            s_subscribed = event->subscribe.cur_notify != 0;
        } else if (event->subscribe.attr_handle == s_feed_handle) {
            s_feed_on = event->subscribe.cur_notify != 0;
            s_feed_reset = s_feed_on;
        }
        return 0;
    case BLE_GAP_EVENT_MTU:
        s_mtu = event->mtu.value;
        return 0;
    case BLE_GAP_EVENT_ENC_CHANGE:
        if (event->enc_change.status != 0) {
            ESP_LOGW(TAG, "pairing failed (%d), disconnecting", event->enc_change.status);
            (void)ble_gap_terminate(event->enc_change.conn_handle, BLE_ERR_REM_USER_CONN_TERM);
        }
        return 0;
    case BLE_GAP_EVENT_PASSKEY_ACTION:
        if (event->passkey.params.action == BLE_SM_IOACT_DISP) {
            svy_config_t cfg;
            svy_config_get(&cfg);
            struct ble_sm_io io = {.action = BLE_SM_IOACT_DISP, .passkey = cfg.ble_passkey};
            (void)ble_sm_inject_io(event->passkey.conn_handle, &io);
        }
        return 0;
    case BLE_GAP_EVENT_REPEAT_PAIRING: {
        /* The phone forgot the bond: drop ours and pair again. */
        struct ble_gap_conn_desc desc;
        if (ble_gap_conn_find(event->repeat_pairing.conn_handle, &desc) == 0) {
            (void)ble_store_util_delete_peer(&desc.peer_id_addr);
        }
        return BLE_GAP_REPEAT_PAIRING_RETRY;
    }
    default:
        return 0;
    }
}

static void advertise(void)
{
    struct ble_hs_adv_fields fields = {0};
    fields.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
    fields.name = (const uint8_t *)s_name;
    fields.name_len = (uint8_t)strlen(s_name);
    fields.name_is_complete = 1;
    if (ble_gap_adv_set_fields(&fields) != 0) {
        return;
    }
    struct ble_hs_adv_fields rsp = {0};
    rsp.uuids128 = &s_svc_uuid;
    rsp.num_uuids128 = 1;
    rsp.uuids128_is_complete = 1;
    (void)ble_gap_adv_rsp_set_fields(&rsp);

    struct ble_gap_adv_params params = {0};
    params.conn_mode = BLE_GAP_CONN_MODE_UND;
    params.disc_mode = BLE_GAP_DISC_MODE_GEN;
    params.itvl_min = ADV_ITVL_UNITS;
    params.itvl_max = ADV_ITVL_UNITS;
    const int rc = ble_gap_adv_start(s_own_addr_type, NULL, BLE_HS_FOREVER, &params, gap_event, NULL);
    if (rc != 0 && rc != BLE_HS_EALREADY) {
        ESP_LOGW(TAG, "advertising start failed: %d", rc);
    }
}

static void on_sync(void)
{
    (void)ble_hs_util_ensure_addr(0);
    (void)ble_hs_id_infer_auto(0, &s_own_addr_type);
    advertise();
    ESP_LOGI(TAG, "advertising as '%s'", s_name);
}

static void on_reset(int reason)
{
    ESP_LOGW(TAG, "host reset, reason %d", reason);
}

static void host_task(void *param)
{
    (void)param;
    nimble_port_run();
    nimble_port_freertos_deinit();
}

esp_err_t svy_ble_init(void)
{
    s_ops = xQueueCreate(8, sizeof(uint8_t));
    if (s_ops == NULL) {
        return ESP_ERR_NO_MEM;
    }
    svy_radio_device_name(s_name, sizeof(s_name));
    svy_app_set_ble_state(false, false);
    return ESP_OK;
}

static esp_err_t ble_up(void)
{
    esp_err_t err = nimble_port_init();
    if (err != ESP_OK) {
        return err;
    }
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;
    ble_hs_cfg.store_status_cb = ble_store_util_status_rr;
    ble_hs_cfg.sm_io_cap = BLE_SM_IO_CAP_DISP_ONLY;
    ble_hs_cfg.sm_bonding = 1;
    ble_hs_cfg.sm_mitm = 1;
    ble_hs_cfg.sm_sc = 1;
    ble_hs_cfg.sm_our_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
    ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;

    ble_svc_gap_init();
    ble_svc_gatt_init();
    int rc = ble_gatts_count_cfg(s_services);
    if (rc == 0) rc = ble_gatts_add_svcs(s_services);
    if (rc == 0) rc = ble_svc_gap_device_name_set(s_name);
    if (rc != 0) {
        ESP_LOGE(TAG, "GATT setup failed: %d", rc);
        (void)nimble_port_deinit();
        return ESP_FAIL;
    }
    ble_store_config_init();
    nimble_port_freertos_init(host_task);
    return ESP_OK;
}

esp_err_t svy_ble_set_enabled(bool on)
{
    if (s_ops == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    if (on == s_on) {
        return ESP_OK;
    }
    if (on) {
        s_stopping = false;
        s_idle_since = svy_uptime_ms();
        const esp_err_t err = ble_up();
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "Bluetooth start failed: %s", esp_err_to_name(err));
            return err;
        }
        s_on = true;
        svy_app_set_ble_state(true, false);
        ESP_LOGI(TAG, "Bluetooth on (pairing window, off after %u s without a connection)",
                 (unsigned)(IDLE_OFF_MS / 1000u));
        return ESP_OK;
    }
    /* Off: stop the host (drops any connection), then free the controller so
     * the radio belongs to the scanner alone. */
    s_stopping = true;
    s_on = false;
    if (nimble_port_stop() == 0) {
        (void)nimble_port_deinit();
    }
    reset_conn_state();
    (void)xQueueReset(s_ops);
    svy_app_set_ble_state(false, false);
    ESP_LOGI(TAG, "Bluetooth off");
    return ESP_OK;
}

bool svy_ble_enabled(void)
{
    return s_on;
}

void svy_ble_notify_status(const svy_status_t *st)
{
    svy_ble_status_in_t in = {
        .lat_e7 = st->gps.lat_e7,
        .lon_e7 = st->gps.lon_e7,
        .ap_count = st->survey_aps,
        .session_id = st->rec.session,
        .hdop_centi = st->gps.hdop_centi,
        .gps_status = (uint8_t)st->gps.status,
        .sats = st->gps.sats,
        .storage_pct = st->storage_pct,
        .rec_state = (uint8_t)st->rec.state,
    };
    in.flags = (uint8_t)((st->scan.running ? SVY_BLE_F_SCANNING : 0u) |
                         (st->rec.state == SVY_REC_STATE_RECORDING ? SVY_BLE_F_RECORDING : 0u) |
                         (st->usb_attached ? SVY_BLE_F_USB_HOST : 0u) |
                         (st->key_set ? SVY_BLE_F_KEY_SET : 0u) |
                         (st->survey_full ? SVY_BLE_F_SURVEY_FULL : 0u) |
                         (in.storage_pct >= 90u ? SVY_BLE_F_STORAGE_HIGH : 0u));
    uint8_t status[SVY_BLE_STATUS_LEN];
    svy_ble_status_encode(&in, status);
    taskENTER_CRITICAL(&s_status_lock);
    memcpy(s_status, status, sizeof(s_status));
    taskEXIT_CRITICAL(&s_status_lock);

    const uint16_t conn = s_conn;
    if (!s_on || conn == BLE_HS_CONN_HANDLE_NONE || !s_subscribed || !link_is_secure(conn)) {
        return;
    }
    struct os_mbuf *om = ble_hs_mbuf_from_flat(status, sizeof(status));
    if (om != NULL) {
        (void)ble_gatts_notify_custom(conn, s_status_handle, om);
    }
}

/* Sends up to FEED_PER_CALL APs changed since the last one sent, oldest
 * change first. An AP that changes again moves to the end of the change list,
 * so a busy table is coalesced rather than queued. */
static void feed_step(void)
{
    const uint16_t conn = s_conn;
    if (!s_on || !s_feed_on || conn == BLE_HS_CONN_HANDLE_NONE || !link_is_secure(conn)) {
        return;
    }
    if (s_feed_reset) {
        s_feed_reset = false;
        s_feed_since = 0u;
    }
    const size_t cap = s_mtu > 3u ? (size_t)s_mtu - 3u : 20u;
    uint8_t rec[FEED_PER_CALL][SVY_BLE_AP_MAX_LEN];
    size_t len[FEED_PER_CALL];
    uint32_t seq[FEED_PER_CALL];
    const svy_ap_t *page[FEED_PER_CALL];
    bool more = false;

    svy_app_survey_lock();
    const svy_survey_t *sv = svy_app_survey();
    if (sv->seq < s_feed_since) {
        s_feed_since = 0u;                 /* table was cleared */
    }
    const uint32_t n = svy_survey_changed_since(sv, s_feed_since, page, FEED_PER_CALL, &more);
    for (uint32_t i = 0u; i < n; ++i) {
        len[i] = svy_ble_ap_encode(page[i], rec[i], cap < SVY_BLE_AP_MAX_LEN ? cap : SVY_BLE_AP_MAX_LEN);
        seq[i] = page[i]->seq;
    }
    svy_app_survey_unlock();

    for (uint32_t i = 0u; i < n; ++i) {
        if (len[i] == 0u) {
            s_feed_since = seq[i];         /* MTU too small for any record: skip */
            continue;
        }
        struct os_mbuf *om = ble_hs_mbuf_from_flat(rec[i], (uint16_t)len[i]);
        if (om == NULL || ble_gatts_notify_custom(conn, s_feed_handle, om) != 0) {
            return;                        /* out of buffers: retry next call */
        }
        s_feed_since = seq[i];
    }
}

void svy_ble_process(void)
{
    if (!s_on) {
        return;
    }
    if (s_conn == BLE_HS_CONN_HANDLE_NONE &&
        (uint32_t)(svy_uptime_ms() - s_idle_since) >= IDLE_OFF_MS) {
        ESP_LOGI(TAG, "no connection for %u s", (unsigned)(IDLE_OFF_MS / 1000u));
        (void)svy_ble_set_enabled(false);
        return;
    }
    uint8_t op;
    while (xQueueReceive(s_ops, &op, 0) == pdTRUE) {
        ESP_LOGI(TAG, "control opcode 0x%02x", op);
        switch ((svy_ble_op_t)op) {
        case SVY_BLE_OP_SCAN_START: (void)svy_app_scan(true); break;
        case SVY_BLE_OP_SCAN_STOP: (void)svy_app_scan(false); break;
        case SVY_BLE_OP_NEW_SESS: (void)svy_app_record(true); break;
        case SVY_BLE_OP_CLOSE_SESS: (void)svy_app_record(false); break;
        case SVY_BLE_OP_MARK: (void)svy_app_mark(); break;
        }
    }
    feed_step();
}

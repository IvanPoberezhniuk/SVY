#include "svy_app.h"

#include "svy_board.h"
#include "svy_config.h"
#include "svy_scan_util.h"
#include "svy_seal.h"
#include "svy_store.h"

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/idf_additions.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "sdkconfig.h"

#include <string.h>

static const char *TAG = "app";

_Static_assert(SVY_CFG_OWNER_PUB_LEN == SVY_SEAL_PUB_LEN, "stored owner key size");

#define TRACK_LEN 3600u                 /* 1 h at 1 Hz */
#define TICK_MS 1000u
/* Records waiting for the writer. A chunk seal + fsync takes ~30-300 ms
 * (block erase); a dense channel gives <= 64 sightings per ~150 ms dwell,
 * so 512 x 84 B = 43 KB of PSRAM covers ~1 s of worst-case backlog. */
#define QUEUE_LEN 512u
#define DRAIN_MAX 64u                   /* records per lock hold */
#define WRITER_STACK 8192               /* PSA ECDH at session open */
#define WRITER_PRIO 3

/* --- survey ------------------------------------------------------------- */
static SemaphoreHandle_t s_survey_lock;
static svy_survey_t s_survey;

/* --- track ring ------------------------------------------------------------ */
static svy_track_pt_t *s_track;          /* PSRAM, TRACK_LEN */
static uint32_t s_track_seq;             /* count ever written */

/* --- recorder ---------------------------------------------------------------
 * The recorder is driven by the writer task (records, 1 Hz tick) and by the
 * control paths (start/stop, key change), all under s_rec_lock. The scanner
 * only enqueues: sealing and fsync never run in its task. Status readers use
 * the published snapshot and never wait for a write. */
static SemaphoreHandle_t s_rec_lock;
static svy_recorder_t s_rec;
static QueueHandle_t s_queue;            /* svy_record_t, PSRAM */
static svy_seal_ctx_t s_seal;            /* writer side, under s_rec_lock */
static FILE *s_file;
static uint8_t s_sealed[SVY_SEAL_CHUNK_OUT_MAX];

static portMUX_TYPE s_snap_lock = portMUX_INITIALIZER_UNLOCKED;
static svy_recorder_status_t s_snap;
static uint32_t s_rec_dropped;           /* queue full */

/* Owner key cache: NVS is read once at init and on change, not per status. */
static bool s_key_set;
static uint8_t s_owner_pub[SVY_SEAL_PUB_LEN];
static uint8_t s_key_id[SVY_SEAL_KID_LEN];

static volatile bool s_ble_on;
static volatile bool s_ble_connected;
static volatile bool s_usb_attached;
static volatile uint32_t s_usb_rx_frames;
static volatile uint32_t s_usb_rx_errors;

/* ---- recorder ops (called with s_rec_lock held) ---------------------------- */

static bool op_owner_pub(void *ctx, uint8_t pub[SVY_SEAL_PUB_LEN])
{
    (void)ctx;
    taskENTER_CRITICAL(&s_snap_lock);
    const bool set = s_key_set;
    memcpy(pub, s_owner_pub, SVY_SEAL_PUB_LEN);
    taskEXIT_CRITICAL(&s_snap_lock);
    return set;
}

static bool op_storage_mounted(void *ctx)
{
    (void)ctx;
    return svy_store_mounted();
}

static uint8_t op_used_pct(void *ctx)
{
    (void)ctx;
    return svy_store_used_pct();
}

static bool op_unix_at(void *ctx, uint32_t now_ms, uint32_t *unix_s)
{
    (void)ctx;
    uint16_t ms = 0u;
    return svy_gps_get_unix_at(now_ms, unix_s, &ms);
}

static bool op_next_id(void *ctx, uint32_t *id)
{
    (void)ctx;
    return svy_config_next_session_id(id) == ESP_OK;
}

static void op_close(void *ctx)
{
    (void)ctx;
    svy_seal_end(&s_seal);
    svy_store_close(s_file);
    s_file = NULL;
}

static bool op_open(void *ctx, const uint8_t pub[SVY_SEAL_PUB_LEN], uint32_t id, uint32_t created_unix)
{
    if (svy_seal_begin(&s_seal, pub, id, created_unix, NULL, NULL) != ESP_OK) {
        return false;
    }
    if (svy_store_create(id, &s_file) != ESP_OK) {
        op_close(ctx);
        return false;
    }
    if (svy_store_append(s_file, s_seal.header, SVY_SEAL_HEADER_LEN) != ESP_OK) {
        op_close(ctx);
        (void)svy_store_delete(id);   /* no header = no readable session */
        return false;
    }
    return true;
}

static bool op_write_chunk(void *ctx, const uint8_t *plain, uint32_t len, bool final, uint32_t *written)
{
    (void)ctx;
    size_t out_len = 0u;
    if (s_file == NULL ||
        svy_seal_chunk(&s_seal, plain, len, final, s_sealed, sizeof(s_sealed), &out_len) != ESP_OK ||
        svy_store_append(s_file, s_sealed, out_len) != ESP_OK) {
        return false;
    }
    *written = (uint32_t)out_len;
    return true;
}

static void op_event(void *ctx, svy_rec_event_t ev, uint32_t session, uint32_t value)
{
    (void)ctx;
    switch (ev) {
    case SVY_REC_EV_OPENED:
        ESP_LOGI(TAG, "session %lu recording (created %lu)", (unsigned long)session, (unsigned long)value);
        break;
    case SVY_REC_EV_CLOSED:
        ESP_LOGI(TAG, "session %lu closed: %lu records", (unsigned long)session, (unsigned long)value);
        break;
    case SVY_REC_EV_FULL:
        ESP_LOGW(TAG, "storage %lu %% full, closing session %lu", (unsigned long)value,
                 (unsigned long)session);
        break;
    case SVY_REC_EV_FAIL_COUNTER:
        ESP_LOGE(TAG, "recorder error: session counter; retry in %u s",
                 (unsigned)(SVY_RECORDER_RETRY_MS / 1000u));
        break;
    case SVY_REC_EV_FAIL_OPEN:
        ESP_LOGE(TAG, "recorder error: cannot open session %lu; retry in %u s", (unsigned long)value,
                 (unsigned)(SVY_RECORDER_RETRY_MS / 1000u));
        break;
    case SVY_REC_EV_FAIL_WRITE:
        ESP_LOGE(TAG, "recorder error: seal/write after %lu chunks; session %lu closed",
                 (unsigned long)value, (unsigned long)session);
        break;
    }
}

static const svy_recorder_ops_t s_ops = {
    .ctx = NULL,
    .owner_pub = op_owner_pub,
    .storage_mounted = op_storage_mounted,
    .used_pct = op_used_pct,
    .unix_at = op_unix_at,
    .next_id = op_next_id,
    .open = op_open,
    .write_chunk = op_write_chunk,
    .close = op_close,
    .event = op_event,
};

static void publish_locked(void)
{
    svy_recorder_status_t st;
    svy_recorder_status(&s_rec, svy_uptime_ms(), &st);
    taskENTER_CRITICAL(&s_snap_lock);
    s_snap = st;
    taskEXIT_CRITICAL(&s_snap_lock);
}

static svy_rec_state_t snap_state(void)
{
    taskENTER_CRITICAL(&s_snap_lock);
    const svy_rec_state_t st = s_snap.state;
    taskEXIT_CRITICAL(&s_snap_lock);
    return st;
}

static void enqueue(const svy_record_t *rec)
{
    if (xQueueSend(s_queue, rec, 0) != pdTRUE) {
        taskENTER_CRITICAL(&s_snap_lock);
        s_rec_dropped++;
        taskEXIT_CRITICAL(&s_snap_lock);
    }
}

static void fill_position_record(svy_record_t *rec, uint8_t type, uint32_t now)
{
    memset(rec, 0, sizeof(*rec));
    rec->type = type;
    rec->uptime_ms = now;
    svy_position_t pos;
    uint32_t unix_s = 0u;
    uint16_t unix_ms = 0u;
    const bool pos_ok = svy_gps_get_position_at(now, &pos);
    const bool time_ok = svy_gps_get_unix_at(now, &unix_s, &unix_ms);
    svy_scan_apply_fix(rec, &pos, pos_ok, time_ok, unix_s, unix_ms);
}

static void rec_lock(void)
{
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
}

/* Publishes the recorder snapshot for status readers, then releases. */
static void rec_unlock_publish(void)
{
    publish_locked();
    xSemaphoreGive(s_rec_lock);
}

/* Drains queued records into the recorder and runs its 1 Hz tick (session
 * open, track record, 5 s flush, full check). */
static void writer_task(void *arg)
{
    (void)arg;
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    uint32_t next_tick = svy_uptime_ms() + TICK_MS;
    while (true) {
        esp_task_wdt_reset();
        const int32_t wait = (int32_t)(next_tick - svy_uptime_ms());
        svy_record_t rec;
        if (xQueueReceive(s_queue, &rec, wait > 0 ? pdMS_TO_TICKS((uint32_t)wait) : 0) == pdTRUE) {
            rec_lock();
            uint32_t n = 0u;
            do {
                (void)svy_recorder_append(&s_rec, &rec, svy_uptime_ms());
            } while (++n < DRAIN_MAX && xQueueReceive(s_queue, &rec, 0) == pdTRUE);
            rec_unlock_publish();
        }

        const uint32_t now = svy_uptime_ms();
        if ((int32_t)(now - next_tick) < 0) {
            continue;
        }
        next_tick += TICK_MS;
        if ((int32_t)(now - next_tick) >= 0) {
            next_tick = now + TICK_MS;      /* fell behind: don't burst ticks */
        }
        svy_record_t track;
        fill_position_record(&track, SVY_REC_TRACK, now);
        rec_lock();
        svy_recorder_tick(&s_rec, now, &track);
        rec_unlock_publish();
    }
}

static void load_key_cache(void)
{
    uint8_t pub[SVY_SEAL_PUB_LEN];
    uint8_t kid[SVY_SEAL_KID_LEN];
    const bool set = svy_config_get_owner_pub(pub) == ESP_OK && svy_seal_key_id(pub, kid) == ESP_OK;
    taskENTER_CRITICAL(&s_snap_lock);
    s_key_set = set;
    if (set) {
        memcpy(s_owner_pub, pub, sizeof(pub));
        memcpy(s_key_id, kid, sizeof(kid));
    }
    taskEXIT_CRITICAL(&s_snap_lock);
}

/* ---------------------------------------------------------------------- */

esp_err_t svy_app_init(void)
{
    s_survey_lock = xSemaphoreCreateMutex();
    s_rec_lock = xSemaphoreCreateMutex();
    if (s_survey_lock == NULL || s_rec_lock == NULL) {
        return ESP_ERR_NO_MEM;
    }
    const uint32_t slots = (uint32_t)CONFIG_SVY_SURVEY_SLOTS;
    /* One-time PSRAM allocations; nothing in the scan path allocates. */
    svy_ap_t *storage = heap_caps_calloc(slots, sizeof(svy_ap_t), MALLOC_CAP_SPIRAM);
    s_track = heap_caps_calloc(TRACK_LEN, sizeof(svy_track_pt_t), MALLOC_CAP_SPIRAM);
    s_queue = xQueueCreateWithCaps(QUEUE_LEN, sizeof(svy_record_t), MALLOC_CAP_SPIRAM);
    if (storage == NULL || s_track == NULL || s_queue == NULL ||
        !svy_survey_init(&s_survey, storage, slots)) {
        ESP_LOGE(TAG, "PSRAM allocation for survey/track/queue failed");
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "survey table: %lu slots, %lu APs, %u KB PSRAM", (unsigned long)slots,
             (unsigned long)s_survey.max_entries, (unsigned)(slots * sizeof(svy_ap_t) / 1024u));

    if (svy_store_mounted()) {
        const uint32_t max_id = svy_store_max_id();
        if (max_id == UINT32_MAX ||
            svy_config_ensure_session_floor(max_id + 1u) != ESP_OK) {
            ESP_LOGE(TAG, "session counter check failed; ids may collide with stored files");
        }
    }
    load_key_cache();
    svy_recorder_init(&s_rec, &s_ops);
    publish_locked();
    if (xTaskCreate(writer_task, "svy_writer", WRITER_STACK, NULL, WRITER_PRIO, NULL) != pdPASS) {
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}

void svy_app_on_sighting(const svy_record_t *obs)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    (void)svy_survey_add(&s_survey, obs);
    xSemaphoreGive(s_survey_lock);

    if (snap_state() == SVY_REC_STATE_RECORDING) {
        enqueue(obs);
    }
}

void svy_app_tick(void)
{
    const uint32_t now = svy_uptime_ms();
    svy_position_t pos;
    if (!svy_gps_get_position_at(now, &pos)) {
        return;
    }
    uint32_t unix_s = 0u;
    uint16_t ms = 0u;
    (void)svy_gps_get_unix_at(now, &unix_s, &ms);

    /* Track ring (live map), only points with a fix. */
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    svy_track_pt_t *pt = &s_track[s_track_seq % TRACK_LEN];
    pt->lat_e7 = pos.lat_e7;
    pt->lon_e7 = pos.lon_e7;
    pt->unix_s = unix_s;
    pt->fix = 1u;
    pt->seq = ++s_track_seq;
    xSemaphoreGive(s_survey_lock);
}

esp_err_t svy_app_scan(bool run)
{
    return svy_scanner_set_running(run);
}

esp_err_t svy_app_record(bool run)
{
    rec_lock();
    const bool ok = svy_recorder_set_want(&s_rec, run, svy_uptime_ms());
    rec_unlock_publish();
    return ok ? ESP_OK : ESP_ERR_INVALID_STATE;
}

void svy_app_set_recording_allowed(bool allowed)
{
    rec_lock();
    svy_recorder_set_allowed(&s_rec, allowed);
    rec_unlock_publish();
}

esp_err_t svy_app_mark(void)
{
    if (snap_state() != SVY_REC_STATE_RECORDING) {
        return ESP_ERR_INVALID_STATE;
    }
    svy_record_t rec;
    fill_position_record(&rec, SVY_REC_MARK, svy_uptime_ms());
    enqueue(&rec);
    return ESP_OK;
}

void svy_app_survey_clear(void)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    svy_survey_clear(&s_survey);
    xSemaphoreGive(s_survey_lock);
}

esp_err_t svy_app_set_owner_key(const uint8_t pub[SVY_SEAL_PUB_LEN])
{
    if (!svy_seal_pub_is_valid(pub)) {
        return ESP_ERR_INVALID_ARG;
    }
    /* Persist first: on an NVS error the session sealed to the old key
     * simply continues. */
    const esp_err_t err = svy_config_set_owner_pub(pub);
    if (err != ESP_OK) {
        return err;
    }
    load_key_cache();
    /* Close the session sealed to the old key; the next tick opens one
     * sealed to the new key. */
    rec_lock();
    svy_recorder_key_changed(&s_rec, svy_uptime_ms());
    rec_unlock_publish();
    return ESP_OK;
}

void svy_app_set_ble_state(bool on, bool connected)
{
    s_ble_on = on;
    s_ble_connected = connected;
}

void svy_app_set_usb_state(bool attached, uint32_t rx_frames, uint32_t rx_errors)
{
    s_usb_attached = attached;
    s_usb_rx_frames = rx_frames;
    s_usb_rx_errors = rx_errors;
}

void svy_app_status(svy_status_t *out)
{
    memset(out, 0, sizeof(*out));
    const uint32_t now = svy_uptime_ms();
    out->uptime_ms = now;
    svy_gps_get_snapshot(now, &out->gps);
    svy_scanner_get_stats(&out->scan);

    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    out->survey_aps = s_survey.entries;
    out->survey_seq = s_survey.seq;
    out->survey_capacity = s_survey.max_entries;
    out->survey_dropped = s_survey.dropped;
    xSemaphoreGive(s_survey_lock);
    out->survey_full = out->survey_aps >= out->survey_capacity;

    taskENTER_CRITICAL(&s_snap_lock);
    out->rec = s_snap;
    out->rec_dropped = s_rec_dropped;
    out->key_set = s_key_set;
    memcpy(out->key_id, s_key_id, sizeof(out->key_id));
    taskEXIT_CRITICAL(&s_snap_lock);

    size_t total = 0u, used = 0u;
    svy_store_usage(&total, &used);
    out->storage_total = (uint32_t)total;
    out->storage_used = (uint32_t)used;
    out->storage_pct = total == 0u ? 0u : (uint8_t)((uint64_t)used * 100u / total);
    out->usb_attached = s_usb_attached;
    out->usb_rx_frames = s_usb_rx_frames;
    out->usb_rx_errors = s_usb_rx_errors;
    out->ble_on = s_ble_on;
    out->ble_connected = s_ble_connected;
    svy_crash_get(&out->crash);
}

void svy_app_log_status(const svy_status_t *st)
{
    /* Tag and text are parsed by the web app's device log (STATUS_TEXT in
     * device-log-card.constants.ts): change both together. */
    ESP_LOGI("main", "gps %s sats %u | scan %s ch %u sweeps %lu obs %lu | aps %lu | rec %s sess %lu recs %lu",
             svy_gps_status_name(st->gps.status), (unsigned)st->gps.sats, st->scan.running ? "on" : "off",
             (unsigned)st->scan.channel, (unsigned long)st->scan.sweeps,
             (unsigned long)st->scan.sightings, (unsigned long)st->survey_aps,
             svy_rec_state_name(st->rec.state), (unsigned long)st->rec.session,
             (unsigned long)st->rec.records);
}

bool svy_app_session_is_open(uint32_t id)
{
    taskENTER_CRITICAL(&s_snap_lock);
    const bool open = s_snap.state == SVY_REC_STATE_RECORDING && s_snap.session == id;
    taskEXIT_CRITICAL(&s_snap_lock);
    return open;
}

void svy_app_survey_lock(void)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
}

void svy_app_survey_unlock(void)
{
    xSemaphoreGive(s_survey_lock);
}

const svy_survey_t *svy_app_survey(void)
{
    return &s_survey;
}

uint32_t svy_app_track_since(uint32_t since, svy_track_pt_t *out, uint32_t max, uint32_t *latest_seq)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    const uint32_t newest = s_track_seq;
    uint32_t first = since + 1u;
    if (newest >= TRACK_LEN && first + TRACK_LEN <= newest) {
        first = newest - TRACK_LEN + 1u;   /* older points were overwritten */
    }
    uint32_t n = 0u;
    for (uint32_t seq = first; seq <= newest && n < max; ++seq) {
        out[n++] = s_track[(seq - 1u) % TRACK_LEN];
    }
    *latest_seq = n > 0u ? out[n - 1u].seq : newest;
    xSemaphoreGive(s_survey_lock);
    return n;
}

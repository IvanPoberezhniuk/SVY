#include "svy_app.h"

#include "svy_board.h"
#include "svy_config.h"
#include "svy_le.h"
#include "svy_seal.h"
#include "svy_store.h"

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "sdkconfig.h"

#include <string.h>

static const char *TAG = "app";

#define TRACK_LEN 3600u                 /* 1 h at 1 Hz */
#define FLUSH_MS 5000u                  /* max records lost at a power cut */
#define WAIT_TIME_MS 60000u             /* wait this long for GPS time */
#define RETRY_MS 30000u
#define FULL_PCT 98u

/* --- survey ------------------------------------------------------------- */
static SemaphoreHandle_t s_survey_lock;
static svy_survey_t s_survey;

/* --- track ring ------------------------------------------------------------ */
static svy_track_pt_t *s_track;          /* PSRAM, TRACK_LEN */
static uint32_t s_track_seq;             /* count ever written */

/* --- recorder -------------------------------------------------------------- */
static SemaphoreHandle_t s_rec_lock;
static svy_rec_state_t s_rec_state;
static bool s_rec_want;
static uint32_t s_rec_want_ms;
static uint32_t s_rec_fail_ms;
static bool s_rec_failed;
static bool s_rec_allowed = true;     /* false after a failed seal self-test */
static svy_seal_ctx_t s_seal;
static FILE *s_file;
static uint32_t s_session;
static uint32_t s_rec_seq;
static uint32_t s_rec_bytes;
static uint32_t s_rec_chunks;
static uint32_t s_rec_opened_ms;          /* uptime when the session opened */
static uint32_t s_chunk_started_ms;
static uint32_t s_plain_len;
static uint8_t s_plain[SVY_SEAL_CHUNK_MAX];
static uint8_t s_sealed[SVY_SEAL_CHUNK_OUT_MAX];

static bool s_ble_on;
static bool s_ble_connected;
static volatile bool s_usb_attached;
static volatile uint32_t s_usb_rx_frames;
static volatile uint32_t s_usb_rx_errors;

/* ---------------------------------------------------------------------- */

static void rec_fail_locked(const char *why)
{
    ESP_LOGE(TAG, "recorder error: %s; closing session %lu", why, (unsigned long)s_session);
    svy_seal_end(&s_seal);
    svy_store_close(s_file);
    s_file = NULL;
    s_plain_len = 0u;
    svy_secure_zero(s_plain, sizeof(s_plain));
    s_rec_state = SVY_REC_STATE_ERROR;
    s_rec_failed = true;
    s_rec_fail_ms = svy_uptime_ms();
}

static bool flush_locked(bool final)
{
    if (s_file == NULL || (s_plain_len == 0u && !final)) {
        return true;
    }
    size_t out_len = 0u;
    esp_err_t err = svy_seal_chunk(&s_seal, s_plain, s_plain_len, final, s_sealed,
                                   sizeof(s_sealed), &out_len);
    /* The plaintext buffer is wiped as soon as it is sealed. */
    svy_secure_zero(s_plain, s_plain_len);
    s_plain_len = 0u;
    if (err == ESP_OK) {
        err = svy_store_append(s_file, s_sealed, out_len);
    }
    if (err != ESP_OK) {
        rec_fail_locked("seal/write");
        return false;
    }
    s_rec_bytes += (uint32_t)out_len;
    s_rec_chunks++;
    s_chunk_started_ms = svy_uptime_ms();
    return true;
}

static void append_locked(svy_record_t *rec)
{
    if (s_rec_state != SVY_REC_STATE_RECORDING) {
        return;
    }
    rec->seq = s_rec_seq++;
    if (s_plain_len == 0u) {
        s_chunk_started_ms = svy_uptime_ms();
    }
    svy_record_encode(rec, &s_plain[s_plain_len]);
    s_plain_len += SVY_RECORD_SIZE;
    if (s_plain_len >= SVY_SEAL_CHUNK_MAX) {
        (void)flush_locked(false);
    }
}

static void close_locked(svy_rec_state_t next)
{
    if (s_file != NULL) {
        if (flush_locked(true)) {
            ESP_LOGI(TAG, "session %lu closed: %lu records, %lu bytes", (unsigned long)s_session,
                     (unsigned long)s_rec_seq, (unsigned long)s_rec_bytes);
        }
        svy_store_close(s_file);
        s_file = NULL;
    }
    svy_seal_end(&s_seal);
    s_rec_state = next;
}

static void open_locked(uint32_t now)
{
    uint8_t pub[65];
    if (svy_config_get_owner_pub(pub) != ESP_OK) {
        s_rec_state = SVY_REC_STATE_NO_KEY;
        return;
    }
    if (!svy_store_mounted()) {
        s_rec_state = SVY_REC_STATE_ERROR;
        return;
    }
    if (svy_store_used_pct() >= FULL_PCT) {
        s_rec_state = SVY_REC_STATE_FULL;
        return;
    }
    uint32_t unix_s = 0u;
    uint16_t ms = 0u;
    if (!svy_gps_get_unix_at(now, &unix_s, &ms)) {
        if ((uint32_t)(now - s_rec_want_ms) < WAIT_TIME_MS) {
            s_rec_state = SVY_REC_STATE_NO_TIME;
            return;
        }
        unix_s = 0u;   /* records still carry uptime_ms */
    }
    if (s_rec_failed && (uint32_t)(now - s_rec_fail_ms) < RETRY_MS) {
        return;        /* stay in ERROR until the retry delay passes */
    }
    uint32_t id = 0u;
    if (svy_config_next_session_id(&id) != ESP_OK) {
        rec_fail_locked("session counter");
        return;
    }
    if (svy_seal_begin(&s_seal, pub, id, unix_s, NULL, NULL) != ESP_OK) {
        rec_fail_locked("seal begin");
        return;
    }
    if (svy_store_create(id, &s_file) != ESP_OK ||
        svy_store_append(s_file, s_seal.header, SVY_SEAL_HEADER_LEN) != ESP_OK) {
        rec_fail_locked("create file");
        return;
    }
    s_session = id;
    s_rec_seq = 0u;
    s_rec_bytes = SVY_SEAL_HEADER_LEN;
    s_rec_chunks = 0u;
    s_rec_opened_ms = svy_uptime_ms();
    s_plain_len = 0u;
    s_rec_failed = false;
    s_rec_state = SVY_REC_STATE_RECORDING;
    ESP_LOGI(TAG, "session %lu recording (created %lu)", (unsigned long)id, (unsigned long)unix_s);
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
    if (storage == NULL || s_track == NULL || !svy_survey_init(&s_survey, storage, slots)) {
        ESP_LOGE(TAG, "PSRAM allocation for survey/track failed");
        return ESP_ERR_NO_MEM;
    }
    ESP_LOGI(TAG, "survey table: %lu slots, %lu APs, %u KB PSRAM", (unsigned long)slots,
             (unsigned long)s_survey.max_entries, (unsigned)(slots * sizeof(svy_ap_t) / 1024u));
    return ESP_OK;
}

void svy_app_on_sighting(const svy_record_t *obs)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    (void)svy_survey_add(&s_survey, obs);
    xSemaphoreGive(s_survey_lock);

    svy_record_t rec = *obs;
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    append_locked(&rec);
    xSemaphoreGive(s_rec_lock);
}

static void fill_position_record(svy_record_t *rec, uint8_t type, uint32_t now)
{
    memset(rec, 0, sizeof(*rec));
    rec->type = type;
    rec->uptime_ms = now;
    rec->hdop_centi = 0xFFFFu;
    svy_position_t pos;
    if (svy_gps_get_position_at(now, &pos)) {
        rec->flags |= (uint8_t)(pos.flags & (SVY_REC_F_POS_VALID | SVY_REC_F_POS_INTERP));
        rec->lat_e7 = pos.lat_e7;
        rec->lon_e7 = pos.lon_e7;
        rec->alt_dm = pos.alt_dm;
        rec->hdop_centi = pos.hdop_centi;
        rec->speed_dkmh = pos.speed_dkmh;
        rec->course_cdeg = pos.course_cdeg;
        rec->sats = pos.sats;
    }
    if (svy_gps_get_unix_at(now, &rec->unix_s, &rec->ms)) {
        rec->flags |= SVY_REC_F_TIME_VALID;
    }
}

void svy_app_tick(void)
{
    const uint32_t now = svy_uptime_ms();
    svy_record_t rec;
    fill_position_record(&rec, SVY_REC_TRACK, now);

    /* Track ring (live map), only points with a fix. */
    if ((rec.flags & SVY_REC_F_POS_VALID) != 0u) {
        xSemaphoreTake(s_survey_lock, portMAX_DELAY);
        svy_track_pt_t *pt = &s_track[s_track_seq % TRACK_LEN];
        pt->lat_e7 = rec.lat_e7;
        pt->lon_e7 = rec.lon_e7;
        pt->unix_s = rec.unix_s;
        pt->fix = 1u;
        pt->seq = ++s_track_seq;
        xSemaphoreGive(s_survey_lock);
    }

    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    if (s_rec_want) {
        if (s_rec_state != SVY_REC_STATE_RECORDING) {
            open_locked(now);
        }
        if (s_rec_state == SVY_REC_STATE_RECORDING) {
            append_locked(&rec);           /* the track point itself */
            if (s_rec_state == SVY_REC_STATE_RECORDING && s_plain_len > 0u &&
                (uint32_t)(now - s_chunk_started_ms) >= FLUSH_MS) {
                (void)flush_locked(false);
            }
            if (s_rec_state == SVY_REC_STATE_RECORDING && svy_store_used_pct() >= FULL_PCT) {
                ESP_LOGW(TAG, "storage full, closing session");
                close_locked(SVY_REC_STATE_FULL);
            }
        }
    } else if (s_rec_state != SVY_REC_STATE_OFF) {
        close_locked(SVY_REC_STATE_OFF);
    }
    xSemaphoreGive(s_rec_lock);
}

esp_err_t svy_app_scan(bool run)
{
    svy_scanner_set_running(run);
    return ESP_OK;
}

esp_err_t svy_app_record(bool run)
{
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    if (s_rec_state == SVY_REC_STATE_RECORDING) {
        close_locked(SVY_REC_STATE_OFF);
    }
    if (run && !s_rec_allowed) {
        s_rec_want = false;
        s_rec_state = SVY_REC_STATE_ERROR;
        xSemaphoreGive(s_rec_lock);
        return ESP_ERR_INVALID_STATE;
    }
    s_rec_want = run;
    s_rec_want_ms = svy_uptime_ms();
    s_rec_failed = false;
    if (!run) {
        s_rec_state = SVY_REC_STATE_OFF;
    }
    xSemaphoreGive(s_rec_lock);
    return ESP_OK;
}

void svy_app_set_recording_allowed(bool allowed)
{
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    s_rec_allowed = allowed;
    if (!allowed) {
        if (s_rec_state == SVY_REC_STATE_RECORDING) {
            close_locked(SVY_REC_STATE_ERROR);
        }
        s_rec_want = false;
        s_rec_state = SVY_REC_STATE_ERROR;
    }
    xSemaphoreGive(s_rec_lock);
}

esp_err_t svy_app_mark(void)
{
    svy_record_t rec;
    fill_position_record(&rec, SVY_REC_MARK, svy_uptime_ms());
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    const bool recording = s_rec_state == SVY_REC_STATE_RECORDING;
    append_locked(&rec);
    xSemaphoreGive(s_rec_lock);
    return recording ? ESP_OK : ESP_ERR_INVALID_STATE;
}

void svy_app_survey_clear(void)
{
    xSemaphoreTake(s_survey_lock, portMAX_DELAY);
    svy_survey_clear(&s_survey);
    xSemaphoreGive(s_survey_lock);
}

esp_err_t svy_app_set_owner_key(const uint8_t pub[65])
{
    if (!svy_seal_pub_is_valid(pub)) {
        return ESP_ERR_INVALID_ARG;
    }
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    /* Close the session sealed to the old key; the tick opens a new one
     * sealed to the new key. */
    const bool was_recording = s_rec_state == SVY_REC_STATE_RECORDING;
    if (was_recording) {
        close_locked(SVY_REC_STATE_OFF);
    }
    const esp_err_t err = svy_config_set_owner_pub(pub);
    if (s_rec_want) {
        s_rec_state = SVY_REC_STATE_OFF;
        s_rec_want_ms = svy_uptime_ms();
    }
    xSemaphoreGive(s_rec_lock);
    return err;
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

    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    out->rec_state = s_rec_state;
    out->rec_session = s_session;
    out->rec_records = s_rec_seq;
    out->rec_bytes = s_rec_bytes;
    out->rec_chunks = s_rec_chunks;
    out->rec_elapsed_s = s_rec_state == SVY_REC_STATE_RECORDING
                             ? (uint32_t)(now - s_rec_opened_ms) / 1000u   /* wrap-safe */
                             : 0u;
    xSemaphoreGive(s_rec_lock);

    uint8_t pub[65];
    out->key_set = svy_config_get_owner_pub(pub) == ESP_OK &&
                   svy_seal_key_id(pub, out->key_id) == ESP_OK;
    size_t total = 0u, used = 0u;
    svy_store_usage(&total, &used);
    out->storage_total = (uint32_t)total;
    out->storage_used = (uint32_t)used;
    out->usb_attached = s_usb_attached;
    out->usb_rx_frames = s_usb_rx_frames;
    out->usb_rx_errors = s_usb_rx_errors;
    out->ble_on = s_ble_on;
    out->ble_connected = s_ble_connected;
}

bool svy_app_session_is_open(uint32_t id)
{
    xSemaphoreTake(s_rec_lock, portMAX_DELAY);
    const bool open = s_rec_state == SVY_REC_STATE_RECORDING && s_session == id;
    xSemaphoreGive(s_rec_lock);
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

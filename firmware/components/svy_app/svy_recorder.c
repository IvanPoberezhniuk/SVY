#include "svy_recorder.h"

#include "svy_le.h"

#include <string.h>

const char *svy_rec_state_name(svy_rec_state_t s)
{
    switch (s) {
    case SVY_REC_STATE_OFF: return "off";
    case SVY_REC_STATE_RECORDING: return "recording";
    case SVY_REC_STATE_NO_KEY: return "no_key";
    case SVY_REC_STATE_NO_TIME: return "no_time";
    case SVY_REC_STATE_FULL: return "full";
    case SVY_REC_STATE_ERROR: return "error";
    }
    return "off";
}

static void emit(const svy_recorder_t *r, svy_rec_event_t ev, uint32_t value)
{
    if (r->ops->event != NULL) {
        r->ops->event(r->ops->ctx, ev, r->session, value);
    }
}

static void fail(svy_recorder_t *r, svy_rec_event_t why, uint32_t value, uint32_t now_ms)
{
    r->ops->close(r->ops->ctx);
    svy_secure_zero(r->plain, sizeof(r->plain));
    r->plain_len = 0u;
    r->state = SVY_REC_STATE_ERROR;
    r->failed = true;
    r->fail_ms = now_ms;
    emit(r, why, value);
}

/* Seals the buffered records (or an empty FINAL chunk). */
static bool flush(svy_recorder_t *r, bool final, uint32_t now_ms)
{
    if (r->state != SVY_REC_STATE_RECORDING || (r->plain_len == 0u && !final)) {
        return true;
    }
    uint32_t written = 0u;
    const bool ok = r->ops->write_chunk(r->ops->ctx, r->plain, r->plain_len, final, &written);
    svy_secure_zero(r->plain, r->plain_len);
    r->plain_len = 0u;
    if (!ok) {
        fail(r, SVY_REC_EV_FAIL_WRITE, r->chunks, now_ms);
        return false;
    }
    r->bytes += written;
    r->chunks++;
    r->chunk_started_ms = now_ms;
    return true;
}

static void close_session(svy_recorder_t *r, svy_rec_state_t next, uint32_t now_ms)
{
    if (r->state == SVY_REC_STATE_RECORDING) {
        if (flush(r, true, now_ms)) {
            emit(r, SVY_REC_EV_CLOSED, r->seq);
            r->ops->close(r->ops->ctx);
        }
    }
    r->state = next;
}

static void open_session(svy_recorder_t *r, uint32_t now_ms)
{
    uint8_t pub[SVY_SEAL_PUB_LEN];
    if (!r->ops->owner_pub(r->ops->ctx, pub)) {
        r->state = SVY_REC_STATE_NO_KEY;
        return;
    }
    if (!r->ops->storage_mounted(r->ops->ctx)) {
        r->state = SVY_REC_STATE_ERROR;
        return;
    }
    if (r->ops->used_pct(r->ops->ctx) >= SVY_RECORDER_FULL_PCT) {
        r->state = SVY_REC_STATE_FULL;
        return;
    }
    uint32_t unix_s = 0u;
    if (!r->ops->unix_at(r->ops->ctx, now_ms, &unix_s)) {
        if ((uint32_t)(now_ms - r->want_ms) < SVY_RECORDER_WAIT_TIME_MS) {
            r->state = SVY_REC_STATE_NO_TIME;
            return;
        }
        unix_s = 0u;   /* records still carry uptime_ms */
    }
    if (r->failed && (uint32_t)(now_ms - r->fail_ms) < SVY_RECORDER_RETRY_MS) {
        return;        /* stay in ERROR until the retry delay passes */
    }
    uint32_t id = 0u;
    if (!r->ops->next_id(r->ops->ctx, &id)) {
        fail(r, SVY_REC_EV_FAIL_COUNTER, 0u, now_ms);
        return;
    }
    if (!r->ops->open(r->ops->ctx, pub, id, unix_s)) {
        fail(r, SVY_REC_EV_FAIL_OPEN, id, now_ms);
        return;
    }
    r->session = id;
    r->seq = 0u;
    r->bytes = SVY_SEAL_HEADER_LEN;
    r->chunks = 0u;
    r->opened_ms = now_ms;
    r->chunk_started_ms = now_ms;
    r->plain_len = 0u;
    r->failed = false;
    r->state = SVY_REC_STATE_RECORDING;
    emit(r, SVY_REC_EV_OPENED, unix_s);
}

void svy_recorder_init(svy_recorder_t *r, const svy_recorder_ops_t *ops)
{
    memset(r, 0, sizeof(*r));
    r->ops = ops;
    r->state = SVY_REC_STATE_OFF;
    r->allowed = true;
}

bool svy_recorder_append(svy_recorder_t *r, svy_record_t *rec, uint32_t now_ms)
{
    if (r->state != SVY_REC_STATE_RECORDING) {
        return false;
    }
    rec->seq = r->seq++;
    if (r->plain_len == 0u) {
        r->chunk_started_ms = now_ms;
    }
    svy_record_encode(rec, &r->plain[r->plain_len]);
    r->plain_len += SVY_RECORD_SIZE;
    if (r->plain_len >= SVY_SEAL_CHUNK_MAX) {
        (void)flush(r, false, now_ms);
    }
    return true;
}

void svy_recorder_tick(svy_recorder_t *r, uint32_t now_ms, svy_record_t *track)
{
    if (!r->want) {
        /* Not allowed (failed self-test) stays ERROR so the status shows it. */
        if (r->state != SVY_REC_STATE_OFF && r->allowed) {
            close_session(r, SVY_REC_STATE_OFF, now_ms);
        }
        return;
    }
    if (r->state != SVY_REC_STATE_RECORDING) {
        open_session(r, now_ms);
    }
    if (r->state != SVY_REC_STATE_RECORDING) {
        return;
    }
    if (track != NULL) {
        (void)svy_recorder_append(r, track, now_ms);
    }
    if (r->state == SVY_REC_STATE_RECORDING && r->plain_len > 0u &&
        (uint32_t)(now_ms - r->chunk_started_ms) >= SVY_RECORDER_FLUSH_MS) {
        (void)flush(r, false, now_ms);
    }
    if (r->state == SVY_REC_STATE_RECORDING) {
        const uint8_t pct = r->ops->used_pct(r->ops->ctx);
        if (pct >= SVY_RECORDER_FULL_PCT) {
            emit(r, SVY_REC_EV_FULL, pct);
            close_session(r, SVY_REC_STATE_FULL, now_ms);
        }
    }
}

bool svy_recorder_set_want(svy_recorder_t *r, bool run, uint32_t now_ms)
{
    if (r->state == SVY_REC_STATE_RECORDING) {
        close_session(r, SVY_REC_STATE_OFF, now_ms);
    }
    if (run && !r->allowed) {
        r->want = false;
        r->state = SVY_REC_STATE_ERROR;
        return false;
    }
    r->want = run;
    r->want_ms = now_ms;
    r->failed = false;
    if (!run) {
        r->state = SVY_REC_STATE_OFF;
    }
    return true;
}

void svy_recorder_set_allowed(svy_recorder_t *r, bool allowed)
{
    r->allowed = allowed;
    if (!allowed) {
        if (r->state == SVY_REC_STATE_RECORDING) {
            close_session(r, SVY_REC_STATE_ERROR, 0u);
        }
        r->want = false;
        r->state = SVY_REC_STATE_ERROR;
    }
}

void svy_recorder_key_changed(svy_recorder_t *r, uint32_t now_ms)
{
    if (r->state == SVY_REC_STATE_RECORDING) {
        close_session(r, SVY_REC_STATE_OFF, now_ms);
    }
    if (r->want) {
        r->state = SVY_REC_STATE_OFF;
        r->want_ms = now_ms;
    }
}

void svy_recorder_status(const svy_recorder_t *r, uint32_t now_ms, svy_recorder_status_t *out)
{
    out->state = r->state;
    out->session = r->session;
    out->records = r->seq;
    out->bytes = r->bytes;
    out->chunks = r->chunks;
    out->elapsed_s = r->state == SVY_REC_STATE_RECORDING
                         ? (uint32_t)(now_ms - r->opened_ms) / 1000u   /* wrap-safe */
                         : 0u;
}

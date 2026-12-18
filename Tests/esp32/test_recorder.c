/* Host tests for svy_recorder.c: the session state machine and every
 * failure path of CLAUDE.md rule 9 that the recorder owns. */
#include "svy_recorder.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    bool key;
    bool mounted;
    uint8_t pct;
    bool time;
    uint32_t unix_s;
    bool counter_ok;
    uint32_t next_id;
    bool open_ok;
    bool write_ok;
    /* observed */
    bool is_open;
    uint32_t opened_id;
    uint32_t created_unix;
    uint32_t opens;
    uint32_t closes;
    uint32_t chunks;
    uint32_t final_chunks;
    uint32_t last_len;
    uint32_t plain_bytes;
    uint32_t events[6];
    uint8_t first_rec_type;
} fake_t;

static bool f_owner(void *ctx, uint8_t pub[SVY_SEAL_PUB_LEN])
{
    fake_t *f = ctx;
    memset(pub, 0x04, SVY_SEAL_PUB_LEN);
    return f->key;
}
static bool f_mounted(void *ctx) { return ((fake_t *)ctx)->mounted; }
static uint8_t f_pct(void *ctx) { return ((fake_t *)ctx)->pct; }
static bool f_unix(void *ctx, uint32_t now_ms, uint32_t *unix_s)
{
    fake_t *f = ctx;
    *unix_s = f->unix_s + now_ms / 1000u;
    return f->time;
}
static bool f_next(void *ctx, uint32_t *id)
{
    fake_t *f = ctx;
    if (!f->counter_ok) return false;
    *id = f->next_id++;
    return true;
}
static bool f_open(void *ctx, const uint8_t pub[SVY_SEAL_PUB_LEN], uint32_t id, uint32_t created)
{
    fake_t *f = ctx;
    (void)pub;
    assert(!f->is_open);
    f->opens++;
    if (!f->open_ok) return false;      /* the op cleans up itself */
    f->is_open = true;
    f->opened_id = id;
    f->created_unix = created;
    return true;
}
static bool f_write(void *ctx, const uint8_t *plain, uint32_t len, bool final, uint32_t *written)
{
    fake_t *f = ctx;
    assert(f->is_open);
    assert(len % SVY_RECORD_SIZE == 0u && len <= SVY_SEAL_CHUNK_MAX);
    assert(len > 0u || final);
    if (len > 0u && f->chunks == 0u && f->plain_bytes == 0u) f->first_rec_type = plain[0];
    if (!f->write_ok) return false;
    f->chunks++;
    f->final_chunks += final ? 1u : 0u;
    f->last_len = len;
    f->plain_bytes += len;
    *written = 4u + len + 16u;
    return true;
}
static void f_close(void *ctx)
{
    fake_t *f = ctx;
    if (f->is_open) f->closes++;
    f->is_open = false;
}
static void f_event(void *ctx, svy_rec_event_t ev, uint32_t session, uint32_t value)
{
    (void)session;
    (void)value;
    ((fake_t *)ctx)->events[ev]++;
}

static fake_t s_f;
static const svy_recorder_ops_t s_ops = {
    .ctx = &s_f, .owner_pub = f_owner, .storage_mounted = f_mounted, .used_pct = f_pct,
    .unix_at = f_unix, .next_id = f_next, .open = f_open, .write_chunk = f_write,
    .close = f_close, .event = f_event,
};

static void reset(svy_recorder_t *r)
{
    memset(&s_f, 0, sizeof(s_f));
    s_f.key = true;
    s_f.mounted = true;
    s_f.pct = 10u;
    s_f.time = true;
    s_f.unix_s = 1700000000u;
    s_f.counter_ok = true;
    s_f.next_id = 7u;
    s_f.open_ok = true;
    s_f.write_ok = true;
    svy_recorder_init(r, &s_ops);
}

static svy_record_t obs(void)
{
    svy_record_t rec;
    memset(&rec, 0, sizeof(rec));
    rec.type = SVY_REC_OBS;
    rec.channel = 6u;
    return rec;
}

static bool all_zero(const uint8_t *p, size_t n)
{
    for (size_t i = 0u; i < n; ++i) {
        if (p[i] != 0u) return false;
    }
    return true;
}

static svy_recorder_t s_r;

static void test_open_append_close(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    svy_record_t rec = obs();
    assert(!svy_recorder_append(r, &rec, 0u));           /* off: dropped */
    assert(svy_recorder_set_want(r, true, 0u));
    svy_recorder_tick(r, 1000u, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING);
    assert(s_f.opened_id == 7u && s_f.created_unix == 1700000001u);
    assert(r->bytes == SVY_SEAL_HEADER_LEN);

    /* 51 records fill a chunk: written at once, buffer zeroed. */
    for (uint32_t i = 0u; i < SVY_SEAL_CHUNK_RECORDS; ++i) {
        rec = obs();
        assert(svy_recorder_append(r, &rec, 1100u));
        assert(rec.seq == i);
    }
    assert(s_f.chunks == 1u && s_f.last_len == SVY_SEAL_CHUNK_MAX);
    assert(r->plain_len == 0u && all_zero(r->plain, sizeof(r->plain)));

    /* A partial chunk is flushed once it is FLUSH_MS old. */
    rec = obs();
    (void)svy_recorder_append(r, &rec, 2000u);
    svy_recorder_tick(r, 2000u + SVY_RECORDER_FLUSH_MS - 1u, NULL);
    assert(s_f.chunks == 1u);
    svy_recorder_tick(r, 2000u + SVY_RECORDER_FLUSH_MS, NULL);
    assert(s_f.chunks == 2u && s_f.last_len == SVY_RECORD_SIZE);

    svy_recorder_status_t st;
    svy_recorder_status(r, 12000u, &st);
    assert(st.state == SVY_REC_STATE_RECORDING && st.session == 7u && st.records == 52u);
    assert(st.chunks == 2u && st.elapsed_s == 11u);

    /* Stop: FINAL (empty) chunk, then close. */
    assert(svy_recorder_set_want(r, false, 13000u));
    assert(s_f.final_chunks == 1u && s_f.closes == 1u && !s_f.is_open);
    assert(r->state == SVY_REC_STATE_OFF);
    assert(s_f.events[SVY_REC_EV_OPENED] == 1u && s_f.events[SVY_REC_EV_CLOSED] == 1u);
}

static void test_track_record_first(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    (void)svy_recorder_set_want(r, true, 0u);
    svy_record_t track = obs();
    track.type = SVY_REC_TRACK;
    svy_recorder_tick(r, 0u, &track);                     /* opens, then appends the track */
    assert(r->seq == 1u && track.seq == 0u);
    (void)svy_recorder_set_want(r, false, 100u);
    assert(s_f.first_rec_type == SVY_REC_TRACK);
}

static void test_no_key_then_key(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    s_f.key = false;
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 1000u, NULL);
    assert(r->state == SVY_REC_STATE_NO_KEY && s_f.opens == 0u);
    s_f.key = true;
    svy_recorder_key_changed(r, 2000u);
    svy_recorder_tick(r, 3000u, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING);
}

static void test_key_change_closes_session(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    svy_recorder_key_changed(r, 500u);
    assert(s_f.closes == 1u && s_f.final_chunks == 1u && r->state == SVY_REC_STATE_OFF);
    svy_recorder_tick(r, 1000u, NULL);                    /* new session, new key */
    assert(r->state == SVY_REC_STATE_RECORDING && s_f.opened_id == 8u);
}

static void test_no_time_waits_then_records(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    s_f.time = false;
    (void)svy_recorder_set_want(r, true, 1000u);
    svy_recorder_tick(r, 1000u + SVY_RECORDER_WAIT_TIME_MS - 1u, NULL);
    assert(r->state == SVY_REC_STATE_NO_TIME && s_f.opens == 0u);
    svy_recorder_tick(r, 1000u + SVY_RECORDER_WAIT_TIME_MS, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING && s_f.created_unix == 0u);
}

static void test_storage(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    s_f.mounted = false;
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    assert(r->state == SVY_REC_STATE_ERROR && s_f.opens == 0u);

    reset(r);
    s_f.pct = SVY_RECORDER_FULL_PCT;                     /* full before opening */
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    assert(r->state == SVY_REC_STATE_FULL && s_f.opens == 0u);

    reset(r);                                            /* fills while recording */
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    svy_record_t rec = obs();
    (void)svy_recorder_append(r, &rec, 100u);
    s_f.pct = SVY_RECORDER_FULL_PCT;
    svy_recorder_tick(r, 1000u, NULL);
    assert(r->state == SVY_REC_STATE_FULL && s_f.final_chunks == 1u && s_f.closes == 1u);
    assert(s_f.events[SVY_REC_EV_FULL] == 1u);
    svy_recorder_tick(r, 2000u, NULL);                    /* stays FULL, no new file */
    assert(r->state == SVY_REC_STATE_FULL && s_f.opens == 1u);
}

static void test_write_failure_and_retry(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    svy_record_t rec;
    s_f.write_ok = false;                                 /* power/flash error mid-session */
    for (uint32_t i = 0u; i < SVY_SEAL_CHUNK_RECORDS; ++i) {
        rec = obs();
        (void)svy_recorder_append(r, &rec, 100u);
    }
    assert(r->state == SVY_REC_STATE_ERROR && !s_f.is_open && s_f.closes == 1u);
    assert(r->plain_len == 0u && all_zero(r->plain, sizeof(r->plain)));
    assert(s_f.events[SVY_REC_EV_FAIL_WRITE] == 1u);
    rec = obs();
    assert(!svy_recorder_append(r, &rec, 200u));          /* dropped while in ERROR */

    s_f.write_ok = true;
    svy_recorder_tick(r, 100u + SVY_RECORDER_RETRY_MS - 1u, NULL);
    assert(r->state == SVY_REC_STATE_ERROR && s_f.opens == 1u);
    svy_recorder_tick(r, 100u + SVY_RECORDER_RETRY_MS, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING && s_f.opened_id == 8u);
}

static void test_open_failure_retries_with_new_id(void)
{
    /* E.g. the id collides with an existing file (NVS was erased): each
     * retry uses the next id, 30 s apart. */
    svy_recorder_t *r = &s_r;
    reset(r);
    s_f.open_ok = false;
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    assert(r->state == SVY_REC_STATE_ERROR && s_f.events[SVY_REC_EV_FAIL_OPEN] == 1u);
    assert(r->session == 0u);                             /* failed id is not reported */
    s_f.open_ok = true;
    svy_recorder_tick(r, SVY_RECORDER_RETRY_MS, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING && s_f.opened_id == 8u && r->session == 8u);

    reset(r);
    s_f.counter_ok = false;
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    assert(r->state == SVY_REC_STATE_ERROR && s_f.opens == 0u);
    assert(s_f.events[SVY_REC_EV_FAIL_COUNTER] == 1u);
}

static void test_not_allowed(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    svy_recorder_set_allowed(r, false);                   /* closes the open session */
    assert(s_f.closes == 1u && r->state == SVY_REC_STATE_ERROR);
    assert(!svy_recorder_set_want(r, true, 100u));
    svy_recorder_tick(r, 1000u, NULL);
    assert(r->state == SVY_REC_STATE_ERROR && s_f.opens == 1u);
}

static void test_restart_opens_new_session(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    (void)svy_recorder_set_want(r, true, 0u);
    svy_recorder_tick(r, 0u, NULL);
    assert(svy_recorder_set_want(r, true, 500u));         /* "new session" */
    assert(s_f.closes == 1u && r->state == SVY_REC_STATE_OFF);
    svy_recorder_tick(r, 1000u, NULL);
    assert(r->state == SVY_REC_STATE_RECORDING && s_f.opened_id == 8u);
}

static void test_wrap(void)
{
    svy_recorder_t *r = &s_r;
    reset(r);
    const uint32_t t0 = 0xFFFFF000u;                      /* 4 s before the uptime wrap */
    (void)svy_recorder_set_want(r, true, t0);
    svy_recorder_tick(r, t0, NULL);
    svy_record_t rec = obs();
    (void)svy_recorder_append(r, &rec, t0);
    svy_recorder_tick(r, t0 + SVY_RECORDER_FLUSH_MS, NULL);
    assert(s_f.chunks == 1u);
    svy_recorder_status_t st;
    svy_recorder_status(r, t0 + 10000u, &st);
    assert(st.elapsed_s == 10u);
}

static void test_state_names(void)
{
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_OFF), "off") == 0);
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_RECORDING), "recording") == 0);
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_NO_KEY), "no_key") == 0);
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_NO_TIME), "no_time") == 0);
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_FULL), "full") == 0);
    assert(strcmp(svy_rec_state_name(SVY_REC_STATE_ERROR), "error") == 0);
    assert(strcmp(svy_rec_state_name((svy_rec_state_t)99), "off") == 0);
}

int main(void)
{
    test_state_names();
    test_open_append_close();
    test_track_record_first();
    test_no_key_then_key();
    test_key_change_closes_session();
    test_no_time_waits_then_records();
    test_storage();
    test_write_failure_and_retry();
    test_open_failure_retries_with_new_id();
    test_not_allowed();
    test_restart_opens_new_session();
    test_wrap();
    puts("test_recorder: OK");
    return 0;
}

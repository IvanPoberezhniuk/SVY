#ifndef SVY_RECORDER_H
#define SVY_RECORDER_H

/* Recorder state machine: decides when a sealed session opens, when a chunk
 * is flushed and when the session closes. Pure C (no ESP-IDF headers): the
 * crypto, file and NVS work goes through svy_recorder_ops_t, so every failure
 * path is host-tested in Tests/esp32/test_recorder.c. svy_app.c supplies the
 * real ops and serialises access (one lock); this module is not thread-safe.
 *
 * Failure behaviour (docs/architecture.md):
 *   no owner key        -> NO_KEY, nothing written
 *   storage not mounted -> ERROR (retried every tick)
 *   storage >= 98 %     -> FULL before opening; an open session is closed
 *                          with a FINAL chunk
 *   no GPS time         -> NO_TIME for up to 60 s, then open with created 0
 *                          (records still carry uptime_ms)
 *   open/write failure  -> the ops end the seal (key zeroed) and close the
 *                          file, the plaintext buffer is zeroed, ERROR, retry
 *                          after 30 s with a new session id
 *   power cut           -> at most FLUSH_MS of records lost: a chunk is
 *                          sealed and fsync'd when full or 5 s old
 *
 * The plaintext buffer is zeroed as soon as each chunk is sealed. */

#include "svy_record.h"
#include "svy_seal_format.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define SVY_RECORDER_FLUSH_MS 5000u        /* max records lost at a power cut */
#define SVY_RECORDER_WAIT_TIME_MS 60000u   /* wait this long for GPS time */
#define SVY_RECORDER_RETRY_MS 30000u
#define SVY_RECORDER_FULL_PCT 98u

typedef enum {
    SVY_REC_STATE_OFF = 0,
    SVY_REC_STATE_RECORDING = 1,
    SVY_REC_STATE_NO_KEY = 2,
    SVY_REC_STATE_NO_TIME = 3,
    SVY_REC_STATE_FULL = 4,
    SVY_REC_STATE_ERROR = 5,
} svy_rec_state_t;

/* "off" | "recording" | "no_key" | "no_time" | "full" | "error" (docs/api.md);
 * unknown -> "off". */
const char *svy_rec_state_name(svy_rec_state_t s);

typedef enum {
    SVY_REC_EV_OPENED = 0,         /* value = created_unix */
    SVY_REC_EV_CLOSED = 1,         /* value = records */
    SVY_REC_EV_FULL = 2,           /* value = used percent */
    SVY_REC_EV_FAIL_COUNTER = 3,   /* session counter (NVS) failed */
    SVY_REC_EV_FAIL_OPEN = 4,      /* seal begin / create / header failed; value = id */
    SVY_REC_EV_FAIL_WRITE = 5,     /* seal or append failed; value = chunks written */
} svy_rec_event_t;

typedef struct {
    void *ctx;
    /* Copies the owner's public key; false when none is set. */
    bool (*owner_pub)(void *ctx, uint8_t pub[SVY_SEAL_PUB_LEN]);
    bool (*storage_mounted)(void *ctx);
    uint8_t (*used_pct)(void *ctx);
    /* GPS unix seconds at uptime now_ms; false without valid GPS time. */
    bool (*unix_at)(void *ctx, uint32_t now_ms, uint32_t *unix_s);
    /* Next session id, persisted before it is returned. */
    bool (*next_id)(void *ctx, uint32_t *id);
    /* Begins sealing, creates the file and writes the header. On failure it
     * cleans up itself: seal ended, partial file removed. */
    bool (*open)(void *ctx, const uint8_t pub[SVY_SEAL_PUB_LEN], uint32_t id, uint32_t created_unix);
    /* Seals len plaintext bytes as one chunk and appends + fsyncs it.
     * *written = bytes added to the file. */
    bool (*write_chunk)(void *ctx, const uint8_t *plain, uint32_t len, bool final, uint32_t *written);
    /* Ends sealing (session key destroyed) and closes the file. Called
     * after a FINAL chunk and on every failure; must be safe when nothing
     * is open. */
    void (*close)(void *ctx);
    /* Optional (NULL = silent). */
    void (*event)(void *ctx, svy_rec_event_t ev, uint32_t session, uint32_t value);
} svy_recorder_ops_t;

typedef struct {
    const svy_recorder_ops_t *ops;
    svy_rec_state_t state;
    bool want;                 /* a control path asked to record */
    bool allowed;              /* false after a failed seal self-test */
    bool failed;               /* last open/write failed: wait RETRY_MS */
    uint32_t want_ms;
    uint32_t fail_ms;
    uint32_t session;
    uint32_t seq;              /* records in the session */
    uint32_t bytes;            /* file size */
    uint32_t chunks;
    uint32_t opened_ms;
    uint32_t chunk_started_ms;
    uint32_t plain_len;
    uint8_t plain[SVY_SEAL_CHUNK_MAX];
} svy_recorder_t;

typedef struct {
    svy_rec_state_t state;
    uint32_t session;
    uint32_t records;
    uint32_t bytes;
    uint32_t chunks;
    uint32_t elapsed_s;        /* 0 when not recording */
} svy_recorder_status_t;

void svy_recorder_init(svy_recorder_t *r, const svy_recorder_ops_t *ops);

/* Appends one record (seq assigned here) to the open session; a full chunk
 * is sealed and written at once. Returns false when not recording (the
 * record is dropped, as it would be without a session). */
bool svy_recorder_append(svy_recorder_t *r, svy_record_t *rec, uint32_t now_ms);

/* 1 Hz: opens a session when one is wanted, appends the track record (may
 * be NULL), flushes a chunk older than FLUSH_MS, closes on full storage, or
 * closes when recording is no longer wanted. */
void svy_recorder_tick(svy_recorder_t *r, uint32_t now_ms, svy_record_t *track);

/* true: close any open session and open a new one at the next tick.
 * false: close. Returns false (and shows ERROR) when recording is not
 * allowed. */
bool svy_recorder_set_want(svy_recorder_t *r, bool run, uint32_t now_ms);

void svy_recorder_set_allowed(svy_recorder_t *r, bool allowed);

/* The owner key changed: close the session sealed to the old key; the next
 * tick opens one sealed to the new key if recording is wanted. */
void svy_recorder_key_changed(svy_recorder_t *r, uint32_t now_ms);

void svy_recorder_status(const svy_recorder_t *r, uint32_t now_ms, svy_recorder_status_t *out);

#endif /* SVY_RECORDER_H */

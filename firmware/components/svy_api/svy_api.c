#include "svy_api.h"

#include "svy_board.h"
#include "svy_config.h"
#include "svy_scanner.h"
#include "svy_seal.h"
#include "svy_store.h"

#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "mbedtls/base64.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static const char *TAG = "api";

#define METHOD_MAX 8u
#define PATH_MAX_LEN 96u
#define APS_PAGE_MAX 200u
#define TRACK_PAGE_MAX 600u
#define FLUSH_AT 3584u         /* batch streamed JSON into frames of <= 4 KB */

typedef struct {
    char method[METHOD_MAX];
    char path[PATH_MAX_LEN];   /* without the query */
    const char *query;         /* after '?', inside the request, or "" */
    size_t query_len;
    const char *body;
    size_t body_len;
} request_t;

static char s_out[4096];       /* response buffer (one request at a time) */
static svy_ap_t *s_aps_copy;   /* PSRAM, APS_PAGE_MAX; link task only */

esp_err_t svy_api_init(void)
{
    s_aps_copy = heap_caps_malloc(APS_PAGE_MAX * sizeof(svy_ap_t), MALLOC_CAP_SPIRAM);
    return s_aps_copy != NULL ? ESP_OK : ESP_ERR_NO_MEM;
}

/* ---- output helpers ----------------------------------------------------- */

static void send_buf(svy_api_out_t *out, uint16_t status, const char *buf, size_t len)
{
    if (out->head(out, status, SVY_API_KIND_JSON, (uint32_t)len) != ESP_OK) return;
    if (len > 0u && out->data(out, buf, len) != ESP_OK) return;
    (void)out->end(out);
}

static void send_json(svy_api_out_t *out, const svy_json_t *j)
{
    if (j->overflow) {
        static const char msg[] = "{\"error\":\"internal\",\"detail\":\"response too large\"}";
        send_buf(out, 500u, msg, sizeof(msg) - 1u);
        return;
    }
    send_buf(out, 200u, j->buf, j->len);
}

static void send_error(svy_api_out_t *out, uint16_t status, const char *code, const char *detail)
{
    char buf[192];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    svy_json_raw(&j, "{\"error\":");
    svy_json_cstr(&j, code);
    svy_json_raw(&j, ",\"detail\":");
    svy_json_cstr(&j, detail);
    svy_json_raw(&j, "}");
    if (j.overflow) {              /* a long escaped detail: keep the JSON valid */
        svy_json_init(&j, buf, sizeof(buf));
        svy_json_raw(&j, "{\"error\":");
        svy_json_cstr(&j, code);
        svy_json_raw(&j, ",\"detail\":\"\"}");
    }
    send_buf(out, status, buf, j.len);
}

static void send_ok(svy_api_out_t *out)
{
    static const char ok[] = "{\"ok\":true}";
    send_buf(out, 200u, ok, sizeof(ok) - 1u);
}

/* Streamed JSON of unknown length: items are appended to s_out and flushed
 * as RESP_DATA when the buffer is nearly full. */
typedef struct {
    svy_api_out_t *out;
    esp_err_t err;
    svy_json_t j;
} stream_t;

static void stream_begin(stream_t *s, svy_api_out_t *out)
{
    s->out = out;
    s->err = out->head(out, 200u, SVY_API_KIND_JSON, SVY_API_LEN_UNKNOWN);
    svy_json_init(&s->j, s_out, sizeof(s_out));
}

static void stream_flush(stream_t *s)
{
    if (s->err == ESP_OK && s->j.len > 0u) {
        s->err = s->out->data(s->out, s->j.buf, s->j.len);
    }
    svy_json_init(&s->j, s_out, sizeof(s_out));
}

static void stream_maybe_flush(stream_t *s)
{
    if (s->j.len >= FLUSH_AT) {
        stream_flush(s);
    }
}

static void stream_end(stream_t *s)
{
    stream_flush(s);
    if (s->err == ESP_OK) {
        (void)s->out->end(s->out);
    }
}

/* ---- request parsing ---------------------------------------------------- */

static bool parse_request(const char *req, size_t len, request_t *r)
{
    const char *nl = memchr(req, '\n', len);
    const size_t line_len = nl != NULL ? (size_t)(nl - req) : len;
    const char *sp = memchr(req, ' ', line_len);
    if (sp == NULL || (size_t)(sp - req) >= METHOD_MAX || sp == req) {
        return false;
    }
    memcpy(r->method, req, (size_t)(sp - req));
    r->method[sp - req] = '\0';
    const char *path = sp + 1;
    const size_t full_len = line_len - (size_t)(path - req);
    const char *q = memchr(path, '?', full_len);
    const size_t path_len = q != NULL ? (size_t)(q - path) : full_len;
    if (path_len == 0u || path_len >= PATH_MAX_LEN || path[0] != '/') {
        return false;
    }
    memcpy(r->path, path, path_len);
    r->path[path_len] = '\0';
    r->query = q != NULL ? q + 1 : "";
    r->query_len = q != NULL ? full_len - path_len - 1u : 0u;
    r->body = nl != NULL ? nl + 1 : "";
    r->body_len = nl != NULL ? len - line_len - 1u : 0u;
    return true;
}

/* "since=12&limit=50": the decimal value of `key`. */
static bool query_u32(const request_t *r, const char *key, uint32_t *out)
{
    const size_t key_len = strlen(key);
    const char *p = r->query;
    const char *end = r->query + r->query_len;
    while (p < end) {
        const char *amp = memchr(p, '&', (size_t)(end - p));
        const char *item_end = amp != NULL ? amp : end;
        if ((size_t)(item_end - p) > key_len + 1u && memcmp(p, key, key_len) == 0 && p[key_len] == '=') {
            uint32_t v = 0u;
            const char *d = p + key_len + 1u;
            if (d == item_end) return false;
            for (; d < item_end; ++d) {
                if (*d < '0' || *d > '9' || v > 429496728u) return false;
                v = v * 10u + (uint32_t)(*d - '0');
            }
            *out = v;
            return true;
        }
        p = item_end + 1;
    }
    return false;
}

static bool path_session_id(const char *path, uint32_t *id)
{
    static const char prefix[] = "/api/sessions/";
    if (strncmp(path, prefix, sizeof(prefix) - 1u) != 0) {
        return false;
    }
    const char *p = path + sizeof(prefix) - 1u;
    char *end = NULL;
    const unsigned long v = strtoul(p, &end, 10);
    if (end == p || *end != '\0') {
        return false;
    }
    *id = (uint32_t)v;
    return true;
}

/* Parses the request body as a JSON object. NULL + error sent on failure. */
static cJSON *read_json(const request_t *r, svy_api_out_t *out)
{
    if (r->body_len == 0u || r->body_len > SVY_API_BODY_MAX) {
        send_error(out, r->body_len > SVY_API_BODY_MAX ? 413u : 400u,
                   r->body_len > SVY_API_BODY_MAX ? "too_large" : "bad_request", "JSON body expected");
        return NULL;
    }
    cJSON *doc = cJSON_ParseWithLength(r->body, r->body_len);
    if (doc == NULL || !cJSON_IsObject(doc)) {
        cJSON_Delete(doc);
        send_error(out, 400u, "bad_request", "invalid JSON");
        return NULL;
    }
    return doc;
}

/* ---- status ------------------------------------------------------------- */

void svy_api_status_json(const svy_status_t *st, svy_json_t *j)
{
    svy_json_printf(j, "{\"fw\":\"%s\",\"uptime_ms\":%lu,\"heap_free\":%u,\"psram_free\":%u,",
                    SVY_FW_VERSION, (unsigned long)st->uptime_ms,
                    (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL),
                    (unsigned)heap_caps_get_free_size(MALLOC_CAP_SPIRAM));
    const svy_gps_snapshot_t *g = &st->gps;
    svy_json_printf(j, "\"gps\":{\"status\":\"%s\",\"has_position\":%s,\"lat\":",
                    svy_gps_status_name(g->status), g->has_position ? "true" : "false");
    svy_json_fixed(j, g->lat_e7, 7u);
    svy_json_raw(j, ",\"lon\":");
    svy_json_fixed(j, g->lon_e7, 7u);
    svy_json_raw(j, ",\"alt_m\":");
    svy_json_fixed(j, g->alt_dm, 1u);
    svy_json_printf(j, ",\"sats\":%u,\"hdop\":", (unsigned)g->sats);
    svy_json_dop(j, g->hdop_centi);
    svy_json_raw(j, ",\"speed_kmh\":");
    svy_json_fixed(j, g->speed_dkmh, 1u);
    svy_json_raw(j, ",\"course_deg\":");
    svy_json_fixed(j, g->course_cdeg, 2u);
    if (g->time_valid) {
        const time_t t = (time_t)g->unix_s;
        struct tm utc;
        (void)gmtime_r(&t, &utc);   /* cannot fail: 32-bit seconds are 1970..2106 */
        svy_json_printf(j, ",\"utc\":\"%04d-%02d-%02dT%02d:%02d:%02dZ\",\"time_valid\":true",
                        utc.tm_year + 1900, utc.tm_mon + 1, utc.tm_mday,
                        utc.tm_hour, utc.tm_min, utc.tm_sec);
    } else {
        svy_json_raw(j, ",\"utc\":null,\"time_valid\":false");
    }
    svy_json_printf(j, ",\"sentences\":%lu,\"errors\":%lu,\"overflows\":%lu,"
                       "\"err\":{\"binary\":%lu,\"long\":%lu,\"checksum\":%lu,\"format\":%lu},\"last_bad\":",
                    (unsigned long)g->sentences, (unsigned long)g->errors,
                    (unsigned long)g->uart_overflows, (unsigned long)g->err_binary,
                    (unsigned long)g->err_long, (unsigned long)g->err_checksum,
                    (unsigned long)g->err_format);
    svy_json_bytes_str(j, (const uint8_t *)g->last_bad, strnlen(g->last_bad, sizeof(g->last_bad)));
    svy_json_raw(j, "},");

    const svy_scanner_stats_t *s = &st->scan;
    svy_json_printf(j, "\"scan\":{\"run\":%s,\"mode\":\"%s\",\"channel\":%u,\"sweeps\":%lu,\"obs\":%lu,"
                       "\"last_sweep_ms\":%lu,\"errors\":%lu,\"overflow\":%lu},",
                    s->running ? "true" : "false", s->active ? "active" : "passive",
                    (unsigned)s->channel, (unsigned long)s->sweeps, (unsigned long)s->sightings,
                    (unsigned long)s->last_sweep_ms, (unsigned long)s->errors,
                    (unsigned long)s->overflow);
    svy_json_printf(j, "\"survey\":{\"aps\":%lu,\"seq\":%lu,\"capacity\":%lu,\"dropped\":%lu,\"full\":%s},",
                    (unsigned long)st->survey_aps, (unsigned long)st->survey_seq,
                    (unsigned long)st->survey_capacity, (unsigned long)st->survey_dropped,
                    st->survey_full ? "true" : "false");
    const svy_recorder_status_t *r = &st->rec;
    svy_json_printf(j, "\"rec\":{\"state\":\"%s\",\"session\":%lu,\"records\":%lu,\"bytes\":%lu,"
                       "\"chunks\":%lu,\"elapsed_s\":%lu,\"dropped\":%lu,\"kid\":",
                    svy_rec_state_name(r->state), (unsigned long)r->session,
                    (unsigned long)r->records, (unsigned long)r->bytes,
                    (unsigned long)r->chunks, (unsigned long)r->elapsed_s,
                    (unsigned long)st->rec_dropped);
    if (st->key_set) {
        svy_json_kid(j, st->key_id);
    } else {
        svy_json_raw(j, "null");
    }
    svy_json_raw(j, "},");
    svy_json_printf(j, "\"storage\":{\"total\":%lu,\"used\":%lu},", (unsigned long)st->storage_total,
                    (unsigned long)st->storage_used);
    svy_json_printf(j, "\"link\":{\"usb\":%s,\"rx_frames\":%lu,\"rx_errors\":%lu},",
                    st->usb_attached ? "true" : "false", (unsigned long)st->usb_rx_frames,
                    (unsigned long)st->usb_rx_errors);
    svy_json_printf(j, "\"ble\":{\"on\":%s,\"connected\":%s},", st->ble_on ? "true" : "false",
                    st->ble_connected ? "true" : "false");
    const svy_crash_info_t *c = &st->crash;
    if (!c->present) {
        svy_json_printf(j, "\"crash\":{\"stored\":false,\"this_boot\":%s}}",
                        c->this_boot ? "true" : "false");
        return;
    }
    svy_json_raw(j, "\"crash\":{\"stored\":true,\"task\":");
    svy_json_bytes_str(j, (const uint8_t *)c->task, strnlen(c->task, sizeof(c->task)));
    svy_json_printf(j, ",\"this_boot\":%s,\"pc\":\"0x%08lx\",\"cause\":%lu,\"vaddr\":\"0x%08lx\","
                       "\"bt_corrupted\":%s,\"bt\":[",
                    c->this_boot ? "true" : "false", (unsigned long)c->pc, (unsigned long)c->exc_cause,
                    (unsigned long)c->exc_vaddr, c->bt_corrupted ? "true" : "false");
    for (uint8_t i = 0u; i < c->bt_depth; ++i) {
        svy_json_printf(j, "%s\"0x%08lx\"", i > 0u ? "," : "", (unsigned long)c->bt[i]);
    }
    svy_json_raw(j, "]}}");
}

static void h_status(svy_api_out_t *out)
{
    svy_status_t st;
    svy_app_status(&st);
    svy_json_t j;
    svy_json_init(&j, s_out, sizeof(s_out));
    svy_api_status_json(&st, &j);
    send_json(out, &j);
}

/* GET /api/gps/sky: satellites in view, for the Status view (docs/api.md).
 * 64 satellites x ~24 B = ~1.6 KB, inside s_out. */
static void h_gps_sky(svy_api_out_t *out)
{
    static svy_gps_sky_t sky;  /* ~600 B: keep it off the link task stack */
    svy_gps_get_sky(svy_uptime_ms(), &sky);
    svy_json_t j;
    svy_json_init(&j, s_out, sizeof(s_out));
    svy_json_printf(&j, "{\"seen\":%s,\"age_ms\":", sky.seen ? "true" : "false");
    if (sky.seen) svy_json_printf(&j, "%lu", (unsigned long)sky.age_ms); else svy_json_raw(&j, "null");
    svy_json_printf(&j, ",\"fix_mode\":%u", (unsigned)sky.fix_mode);
    svy_json_raw(&j, ",\"pdop\":");
    svy_json_dop(&j, sky.pdop_centi);
    svy_json_raw(&j, ",\"hdop\":");
    svy_json_dop(&j, sky.hdop_centi);
    svy_json_raw(&j, ",\"vdop\":");
    svy_json_dop(&j, sky.vdop_centi);
    svy_json_printf(&j, ",\"dropped\":%lu,\"sats\":[", (unsigned long)sky.dropped);
    for (uint8_t i = 0u; i < sky.count; ++i) {
        const svy_nmea_sat_t *s = &sky.sats[i];
        svy_json_printf(&j, "%s[%u,%u,%u,", i > 0u ? "," : "", (unsigned)s->system, (unsigned)s->prn,
                        (unsigned)s->signal_id);
        if (s->elevation_deg == SVY_SAT_NO_ELEVATION) svy_json_raw(&j, "null,");
        else svy_json_printf(&j, "%d,", (int)s->elevation_deg);
        if (s->azimuth_deg == SVY_SAT_NO_AZIMUTH) svy_json_raw(&j, "null,");
        else svy_json_printf(&j, "%u,", (unsigned)s->azimuth_deg);
        svy_json_printf(&j, "%u,%u]", (unsigned)s->cno_dbhz, (sky.used_mask >> i) & 1ULL ? 1u : 0u);
    }
    svy_json_raw(&j, "]}");
    send_json(out, &j);
}

/* ---- live data ---------------------------------------------------------- */

static void h_live_aps(const request_t *r, svy_api_out_t *out)
{
    uint32_t since = 0u;
    uint32_t limit = APS_PAGE_MAX;
    (void)query_u32(r, "since", &since);
    if (query_u32(r, "limit", &limit) && (limit == 0u || limit > APS_PAGE_MAX)) {
        limit = APS_PAGE_MAX;
    }
    /* The page is copied under the survey lock and sent after it is
     * released: streaming 200 APs takes ~0.7 s at 921600 baud, which must
     * not stall the scanner, the writer or the status. */
    static const svy_ap_t *page[APS_PAGE_MAX];
    svy_ap_t *const copy = s_aps_copy;
    if (copy == NULL) {
        send_error(out, 503u, "unavailable", "out of memory");
        return;
    }
    svy_app_survey_lock();
    const svy_survey_t *sv = svy_app_survey();
    bool more = false;
    const uint32_t n = svy_survey_changed_since(sv, since, page, limit, &more);
    for (uint32_t i = 0u; i < n; ++i) {
        copy[i] = *page[i];
    }
    const uint32_t seq = sv->seq;
    svy_app_survey_unlock();

    const uint32_t next = n > 0u ? copy[n - 1u].seq : since;
    stream_t s;
    stream_begin(&s, out);
    svy_json_printf(&s.j, "{\"seq\":%lu,\"next\":%lu,\"more\":%s,\"aps\":[", (unsigned long)seq,
                    (unsigned long)next, more ? "true" : "false");
    for (uint32_t i = 0u; i < n && s.err == ESP_OK; ++i) {
        if (i > 0u) svy_json_raw(&s.j, ",");
        svy_json_ap(&s.j, &copy[i]);
        stream_maybe_flush(&s);
    }
    svy_json_raw(&s.j, "]}");
    stream_end(&s);
}

static void h_live_track(const request_t *r, svy_api_out_t *out)
{
    uint32_t since = 0u;
    (void)query_u32(r, "since", &since);
    static svy_track_pt_t pts[TRACK_PAGE_MAX];
    uint32_t latest = 0u;
    const uint32_t n = svy_app_track_since(since, pts, TRACK_PAGE_MAX, &latest);
    stream_t s;
    stream_begin(&s, out);
    svy_json_printf(&s.j, "{\"seq\":%lu,\"pts\":[", (unsigned long)latest);
    for (uint32_t i = 0u; i < n && s.err == ESP_OK; ++i) {
        svy_json_raw(&s.j, i > 0u ? ",[" : "[");
        svy_json_fixed(&s.j, pts[i].lat_e7, 7u);
        svy_json_raw(&s.j, ",");
        svy_json_fixed(&s.j, pts[i].lon_e7, 7u);   /* flat [lat,lon,unix,fix], not a nested pair */
        svy_json_printf(&s.j, ",%lu,%u]", (unsigned long)pts[i].unix_s, (unsigned)pts[i].fix);
        stream_maybe_flush(&s);
    }
    svy_json_raw(&s.j, "]}");
    stream_end(&s);
}

/* ---- sessions ----------------------------------------------------------- */

static void h_sessions(svy_api_out_t *out)
{
    if (!svy_store_mounted()) {
        send_error(out, 503u, "unavailable", "storage not mounted");
        return;
    }
    static svy_store_entry_t list[SVY_STORE_MAX_LIST];
    const uint32_t n = svy_store_list(list, SVY_STORE_MAX_LIST);
    stream_t s;
    stream_begin(&s, out);
    svy_json_raw(&s.j, "{\"sessions\":[");
    for (uint32_t i = 0u; i < n && s.err == ESP_OK; ++i) {
        const svy_store_entry_t *e = &list[i];
        svy_json_printf(&s.j, "%s{\"id\":%lu,\"bytes\":%lu,\"open\":%s,\"created\":%lu,\"kid\":",
                        i > 0u ? "," : "", (unsigned long)e->id, (unsigned long)e->bytes,
                        svy_app_session_is_open(e->id) ? "true" : "false", (unsigned long)e->created_unix);
        if (e->header_ok) {
            svy_json_kid(&s.j, e->kid);
        } else {
            svy_json_raw(&s.j, "null");
        }
        svy_json_raw(&s.j, "}");
        stream_maybe_flush(&s);
    }
    svy_json_raw(&s.j, "]}");
    stream_end(&s);
}

static void h_session_get(uint32_t id, svy_api_out_t *out)
{
    char path[32];
    svy_store_path(id, path, sizeof(path));
    FILE *f = fopen(path, "rb");
    if (f == NULL) {
        send_error(out, 404u, "not_found", "no such session");
        return;
    }
    /* Ciphertext only. An open session is read up to its last fsync'd
     * chunk, and its size can still grow, so the length is "unknown". */
    if (out->head(out, 200u, SVY_API_KIND_BINARY, SVY_API_LEN_UNKNOWN) != ESP_OK) {
        fclose(f);
        return;
    }
    esp_err_t err = ESP_OK;
    size_t n;
    while (err == ESP_OK && (n = fread(s_out, 1, sizeof(s_out), f)) > 0u) {
        err = out->data(out, s_out, n);
    }
    const bool read_ok = ferror(f) == 0;
    fclose(f);
    if (!read_ok) {
        /* The head is already sent, so there is no way to send an error. No
         * end marker: the host times out instead of keeping a cut file. */
        ESP_LOGE(TAG, "read error in session %lu; download aborted", (unsigned long)id);
        return;
    }
    if (err == ESP_OK) {
        (void)out->end(out);
    }
}

static void h_session_delete(uint32_t id, svy_api_out_t *out)
{
    if (svy_app_session_is_open(id)) {
        send_error(out, 409u, "busy", "session is recording; stop it first");
        return;
    }
    if (svy_store_delete(id) != ESP_OK) {
        send_error(out, 404u, "not_found", "no such session");
        return;
    }
    send_ok(out);
}

/* ---- control ------------------------------------------------------------ */

static void h_bool_control(const request_t *r, svy_api_out_t *out, esp_err_t (*fn)(bool))
{
    cJSON *doc = read_json(r, out);
    if (doc == NULL) {
        return;
    }
    const cJSON *run = cJSON_GetObjectItemCaseSensitive(doc, "run");
    if (!cJSON_IsBool(run)) {
        cJSON_Delete(doc);
        send_error(out, 400u, "bad_request", "{\"run\":true|false} expected");
        return;
    }
    const esp_err_t err = fn(cJSON_IsTrue(run));
    cJSON_Delete(doc);
    if (err == ESP_ERR_INVALID_STATE) {
        send_error(out, 409u, "busy", "not possible in the current state (see logs)");
    } else if (err != ESP_OK) {
        send_error(out, 500u, "internal", esp_err_to_name(err));
    } else {
        send_ok(out);
    }
}

/* ---- config ------------------------------------------------------------- */

static void h_config_get(svy_api_out_t *out)
{
    svy_config_t cfg;
    svy_config_get(&cfg);
    svy_json_t j;
    svy_json_init(&j, s_out, sizeof(s_out));
    svy_json_printf(&j, "{\"scan_mode\":\"%s\",\"dwell_ms\":%u,\"channels\":[",
                    cfg.scan_active ? "active" : "passive", (unsigned)cfg.dwell_ms);
    bool first = true;
    for (unsigned ch = 1u; ch <= SVY_CHANNEL_MAX; ++ch) {
        if ((cfg.channel_mask & (1u << ch)) != 0u) {
            svy_json_printf(&j, "%s%u", first ? "" : ",", ch);
            first = false;
        }
    }
    svy_json_printf(&j, "],\"adaptive\":%s,\"autostart\":%s}", cfg.adaptive ? "true" : "false",
                    cfg.autostart ? "true" : "false");
    send_json(out, &j);
}

static bool json_uint(const cJSON *doc, const char *key, uint32_t min, uint32_t max, uint32_t *out,
                      bool *bad)
{
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(doc, key);
    if (v == NULL) {
        return false;
    }
    if (!cJSON_IsNumber(v) || v->valuedouble < (double)min || v->valuedouble > (double)max ||
        v->valuedouble != (double)(uint32_t)v->valuedouble) {
        *bad = true;
        return false;
    }
    *out = (uint32_t)v->valuedouble;
    return true;
}

static void h_config_post(const request_t *r, svy_api_out_t *out)
{
    cJSON *doc = read_json(r, out);
    if (doc == NULL) {
        return;
    }
    svy_config_t cfg;
    svy_config_get(&cfg);
    bool bad = false;
    uint32_t u;
    if (json_uint(doc, "dwell_ms", SVY_CFG_DWELL_MIN_MS, SVY_CFG_DWELL_MAX_MS, &u, &bad)) cfg.dwell_ms = (uint16_t)u;
    if (json_uint(doc, "ble_passkey", 0u, SVY_CFG_PASSKEY_MAX, &u, &bad)) cfg.ble_passkey = u;
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(doc, "autostart");
    if (v != NULL) { if (cJSON_IsBool(v)) cfg.autostart = cJSON_IsTrue(v); else bad = true; }
    v = cJSON_GetObjectItemCaseSensitive(doc, "adaptive");
    if (v != NULL) { if (cJSON_IsBool(v)) cfg.adaptive = cJSON_IsTrue(v); else bad = true; }
    v = cJSON_GetObjectItemCaseSensitive(doc, "scan_mode");
    if (v != NULL) {
        if (cJSON_IsString(v) && strcmp(v->valuestring, "passive") == 0) cfg.scan_active = false;
        else if (cJSON_IsString(v) && strcmp(v->valuestring, "active") == 0) cfg.scan_active = true;
        else bad = true;
    }
    v = cJSON_GetObjectItemCaseSensitive(doc, "channels");
    if (v != NULL) {
        uint16_t mask = 0u;
        const cJSON *ch;
        if (!cJSON_IsArray(v)) bad = true;
        cJSON_ArrayForEach(ch, v) {
            if (!cJSON_IsNumber(ch) || ch->valuedouble != (double)ch->valueint || ch->valueint < 1 ||
                ch->valueint > (int)SVY_CHANNEL_MAX) { bad = true; break; }
            mask |= (uint16_t)(1u << ch->valueint);
        }
        cfg.channel_mask = mask;
    }
    cJSON_Delete(doc);
    if (bad || !svy_config_validate(&cfg)) {
        send_error(out, 400u, "bad_request", "invalid field value");
        return;
    }
    const esp_err_t err = svy_config_set(&cfg);
    if (err != ESP_OK) {
        send_error(out, 500u, "internal", esp_err_to_name(err));
        return;
    }
    svy_scanner_set_params(cfg.scan_active, cfg.dwell_ms, cfg.channel_mask, cfg.adaptive);
    send_ok(out);
}

/* ---- owner key ---------------------------------------------------------- */

static void h_key_get(svy_api_out_t *out)
{
    uint8_t pub[SVY_SEAL_PUB_LEN];
    uint8_t kid[SVY_SEAL_KID_LEN];
    svy_json_t j;
    svy_json_init(&j, s_out, sizeof(s_out));
    if (svy_config_get_owner_pub(pub) == ESP_OK && svy_seal_key_id(pub, kid) == ESP_OK) {
        unsigned char b64[96];
        size_t n = 0u;
        if (mbedtls_base64_encode(b64, sizeof(b64), &n, pub, sizeof(pub)) != 0) {
            send_error(out, 500u, "internal", "base64 encode failed");
            return;
        }
        svy_json_raw(&j, "{\"set\":true,\"kid\":");
        svy_json_kid(&j, kid);
        svy_json_printf(&j, ",\"pub\":\"%s\"}", (const char *)b64);
    } else {
        svy_json_raw(&j, "{\"set\":false,\"kid\":null,\"pub\":null}");
    }
    send_json(out, &j);
}

static void h_key_post(const request_t *r, svy_api_out_t *out)
{
    cJSON *doc = read_json(r, out);
    if (doc == NULL) {
        return;
    }
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(doc, "pub");
    uint8_t pub[SVY_SEAL_PUB_LEN];
    size_t n = 0u;
    const bool decoded = cJSON_IsString(v) &&
        mbedtls_base64_decode(pub, sizeof(pub), &n, (const unsigned char *)v->valuestring,
                              strlen(v->valuestring)) == 0;
    cJSON_Delete(doc);
    if (!decoded || n != sizeof(pub)) {
        send_error(out, 400u, "bad_request", "pub: base64 of 65-byte SEC1 key");
        return;
    }
    const esp_err_t err = svy_app_set_owner_key(pub);
    if (err == ESP_ERR_INVALID_ARG) {
        send_error(out, 400u, "bad_request", "not a valid P-256 public key");
        return;
    }
    if (err != ESP_OK) {
        send_error(out, 500u, "internal", esp_err_to_name(err));
        return;
    }
    ESP_LOGI(TAG, "owner public key updated");
    h_key_get(out);
}

/* ---- router ------------------------------------------------------------- */

void svy_api_handle(const char *req, size_t len, svy_api_out_t *out)
{
    request_t r;
    if (!parse_request(req, len, &r)) {
        send_error(out, 400u, "bad_request", "\"<METHOD> <PATH>\\n\" expected");
        return;
    }
    const bool get = strcmp(r.method, "GET") == 0;
    const bool post = strcmp(r.method, "POST") == 0;
    const bool del = strcmp(r.method, "DELETE") == 0;
    const char *p = r.path;
    uint32_t id;

    if (get && strcmp(p, "/ping") == 0) {
        send_ok(out);
    } else if (get && strcmp(p, "/api/status") == 0) {
        h_status(out);
    } else if (get && strcmp(p, "/api/gps/sky") == 0) {
        h_gps_sky(out);
    } else if (get && strcmp(p, "/api/live/aps") == 0) {
        h_live_aps(&r, out);
    } else if (get && strcmp(p, "/api/live/track") == 0) {
        h_live_track(&r, out);
    } else if (get && strcmp(p, "/api/sessions") == 0) {
        h_sessions(out);
    } else if ((get || del) && path_session_id(p, &id)) {
        if (get) h_session_get(id, out); else h_session_delete(id, out);
    } else if (post && strcmp(p, "/api/scan") == 0) {
        h_bool_control(&r, out, svy_app_scan);
    } else if (post && strcmp(p, "/api/record") == 0) {
        h_bool_control(&r, out, svy_app_record);
    } else if (post && strcmp(p, "/api/mark") == 0) {
        if (svy_app_mark() == ESP_OK) send_ok(out); else send_error(out, 409u, "busy", "not recording");
    } else if (post && strcmp(p, "/api/survey/clear") == 0) {
        svy_app_survey_clear();
        send_ok(out);
    } else if (get && strcmp(p, "/api/config") == 0) {
        h_config_get(out);
    } else if (post && strcmp(p, "/api/config") == 0) {
        h_config_post(&r, out);
    } else if (get && strcmp(p, "/api/key") == 0) {
        h_key_get(out);
    } else if (post && strcmp(p, "/api/key") == 0) {
        h_key_post(&r, out);
    } else if (del && strcmp(p, "/api/coredump") == 0) {
        if (svy_crash_erase() == ESP_OK) send_ok(out); else send_error(out, 500u, "internal", "erase failed");
    } else {
        send_error(out, 404u, "not_found", p);
    }
}

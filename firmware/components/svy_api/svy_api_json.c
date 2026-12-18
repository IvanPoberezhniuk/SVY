#include "svy_api_json.h"

#include <stdarg.h>
#include <stdio.h>
#include <string.h>

void svy_json_init(svy_json_t *j, char *buf, size_t cap)
{
    j->buf = buf;
    j->cap = cap;
    j->len = 0u;
    j->overflow = cap == 0u;
    if (cap > 0u) {
        buf[0] = '\0';
    }
}

static void put(svy_json_t *j, const char *s, size_t n)
{
    if (j->overflow) {
        return;
    }
    if (j->len + n + 1u > j->cap) {
        j->overflow = true;
        return;
    }
    memcpy(&j->buf[j->len], s, n);
    j->len += n;
    j->buf[j->len] = '\0';
}

void svy_json_raw(svy_json_t *j, const char *s)
{
    put(j, s, strlen(s));
}

void svy_json_printf(svy_json_t *j, const char *fmt, ...)
{
    if (j->overflow) {
        return;
    }
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(&j->buf[j->len], j->cap - j->len, fmt, ap);
    va_end(ap);
    if (n < 0 || (size_t)n >= j->cap - j->len) {
        j->buf[j->len] = '\0';
        j->overflow = true;
        return;
    }
    j->len += (size_t)n;
}

/* Length of a valid UTF-8 sequence at p (1..4), or 0 if invalid. Rejects
 * overlongs, surrogates and code points above U+10FFFF. */
static size_t utf8_seq(const uint8_t *p, size_t left)
{
    const uint8_t c = p[0];
    if (c < 0x80u) return 1u;
    size_t n;
    uint32_t cp;
    if ((c & 0xE0u) == 0xC0u) { n = 2u; cp = c & 0x1Fu; }
    else if ((c & 0xF0u) == 0xE0u) { n = 3u; cp = c & 0x0Fu; }
    else if ((c & 0xF8u) == 0xF0u) { n = 4u; cp = c & 0x07u; }
    else return 0u;
    if (n > left) return 0u;
    for (size_t i = 1u; i < n; ++i) {
        if ((p[i] & 0xC0u) != 0x80u) return 0u;
        cp = (cp << 6) | (p[i] & 0x3Fu);
    }
    static const uint32_t min_cp[5] = {0u, 0u, 0x80u, 0x800u, 0x10000u};
    if (cp < min_cp[n] || cp > 0x10FFFFu || (cp >= 0xD800u && cp <= 0xDFFFu)) return 0u;
    return n;
}

void svy_json_bytes_str(svy_json_t *j, const uint8_t *bytes, size_t len)
{
    put(j, "\"", 1u);
    size_t i = 0u;
    while (i < len) {
        const uint8_t c = bytes[i];
        char esc[8];
        if (c == '"' || c == '\\') {
            esc[0] = '\\';
            esc[1] = (char)c;
            put(j, esc, 2u);
            i++;
        } else if (c < 0x20u || c == 0x7Fu) {
            snprintf(esc, sizeof(esc), "\\u%04x", (unsigned)c);
            put(j, esc, 6u);
            i++;
        } else {
            const size_t n = utf8_seq(&bytes[i], len - i);
            if (n == 0u) {
                snprintf(esc, sizeof(esc), "\\u%04x", (unsigned)c);
                put(j, esc, 6u);
                i++;
            } else {
                put(j, (const char *)&bytes[i], n);
                i += n;
            }
        }
    }
    put(j, "\"", 1u);
}

void svy_json_cstr(svy_json_t *j, const char *s)
{
    svy_json_bytes_str(j, (const uint8_t *)s, strlen(s));
}

void svy_json_fixed(svy_json_t *j, int32_t value, unsigned decimals)
{
    uint32_t div = 1u;
    for (unsigned i = 0u; i < decimals; ++i) div *= 10u;
    const int64_t v = value;
    const uint64_t mag = (uint64_t)(v < 0 ? -v : v);
    if (decimals == 0u) {
        svy_json_printf(j, "%s%llu", v < 0 ? "-" : "", (unsigned long long)mag);
    } else {
        svy_json_printf(j, "%s%llu.%0*llu", v < 0 ? "-" : "", (unsigned long long)(mag / div),
                        (int)decimals, (unsigned long long)(mag % div));
    }
}

void svy_json_bssid(svy_json_t *j, const uint8_t b[6])
{
    svy_json_printf(j, "\"%02x:%02x:%02x:%02x:%02x:%02x\"", b[0], b[1], b[2], b[3], b[4], b[5]);
}

void svy_json_kid(svy_json_t *j, const uint8_t k[8])
{
    svy_json_printf(j, "\"%02x%02x%02x%02x%02x%02x%02x%02x\"", k[0], k[1], k[2], k[3], k[4], k[5], k[6],
                    k[7]);
}

void svy_json_latlon(svy_json_t *j, int32_t lat_e7, int32_t lon_e7)
{
    svy_json_raw(j, "[");
    svy_json_fixed(j, lat_e7, 7u);
    svy_json_raw(j, ",");
    svy_json_fixed(j, lon_e7, 7u);
    svy_json_raw(j, "]");
}

void svy_json_dop(svy_json_t *j, uint16_t centi)
{
    if (centi == 0xFFFFu) {
        svy_json_raw(j, "null");
    } else {
        svy_json_fixed(j, centi, 2u);
    }
}

void svy_json_ap(svy_json_t *j, const svy_ap_t *ap)
{
    svy_json_raw(j, "{\"bssid\":");
    svy_json_bssid(j, ap->bssid);
    svy_json_raw(j, ",\"ssid\":");
    svy_json_bytes_str(j, ap->ssid, ap->ssid_len);
    svy_json_printf(j, ",\"hidden\":%s,\"ch\":%u,\"auth\":%u,\"cipher\":%u,\"phy\":%u,\"rssi\":%d,"
                       "\"n\":%lu,\"first\":%lu,\"last\":%lu,\"seq\":%lu,\"best\":",
                    (ap->flags & SVY_AP_F_HIDDEN) != 0u ? "true" : "false", (unsigned)ap->channel,
                    (unsigned)ap->auth, (unsigned)ap->cipher, (unsigned)ap->phy, (int)ap->rssi_max,
                    (unsigned long)ap->count, (unsigned long)ap->first_unix,
                    (unsigned long)ap->last_unix, (unsigned long)ap->seq);
    if ((ap->flags & SVY_AP_F_HAS_BEST) != 0u) {
        svy_json_latlon(j, ap->best_lat_e7, ap->best_lon_e7);
    } else {
        svy_json_raw(j, "null");
    }
    svy_json_raw(j, ",\"est\":");
    int32_t lat, lon;
    if (svy_ap_estimate(ap, &lat, &lon)) {
        svy_json_latlon(j, lat, lon);
    } else {
        svy_json_raw(j, "null");
    }
    svy_json_raw(j, "}");
}

static int b64_value(char c)
{
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

size_t svy_base64_decode(const char *in, size_t in_len, uint8_t *out, size_t cap)
{
    if (in_len % 4u != 0u) {
        return SIZE_MAX;
    }
    size_t n = 0u;
    for (size_t i = 0u; i < in_len; i += 4u) {
        int v[4];
        int pad = 0;
        for (int k = 0; k < 4; ++k) {
            const char c = in[i + (size_t)k];
            if (c == '=' && i + 4u == in_len && k >= 2) {
                v[k] = 0;
                pad++;
            } else {
                if (pad > 0) return SIZE_MAX;          /* data after '=' */
                v[k] = b64_value(c);
                if (v[k] < 0) return SIZE_MAX;
            }
        }
        const uint32_t triple = ((uint32_t)v[0] << 18) | ((uint32_t)v[1] << 12) |
                                ((uint32_t)v[2] << 6) | (uint32_t)v[3];
        const size_t bytes = 3u - (size_t)pad;
        if (n + bytes > cap) return SIZE_MAX;
        out[n++] = (uint8_t)(triple >> 16);
        if (bytes > 1u) out[n++] = (uint8_t)(triple >> 8);
        if (bytes > 2u) out[n++] = (uint8_t)triple;
    }
    return n;
}

size_t svy_base64_encode(const uint8_t *in, size_t len, char *out, size_t cap)
{
    static const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const size_t need = (len + 2u) / 3u * 4u;
    if (need + 1u > cap) {
        return SIZE_MAX;
    }
    size_t o = 0u;
    for (size_t i = 0u; i < len; i += 3u) {
        const uint32_t b0 = in[i];
        const uint32_t b1 = i + 1u < len ? in[i + 1u] : 0u;
        const uint32_t b2 = i + 2u < len ? in[i + 2u] : 0u;
        const uint32_t triple = (b0 << 16) | (b1 << 8) | b2;
        out[o++] = alphabet[(triple >> 18) & 0x3Fu];
        out[o++] = alphabet[(triple >> 12) & 0x3Fu];
        out[o++] = i + 1u < len ? alphabet[(triple >> 6) & 0x3Fu] : '=';
        out[o++] = i + 2u < len ? alphabet[triple & 0x3Fu] : '=';
    }
    out[o] = '\0';
    return o;
}

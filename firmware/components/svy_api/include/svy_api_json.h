#ifndef SVY_API_JSON_H
#define SVY_API_JSON_H

/* Fixed-buffer JSON writer and base64 for the device API (docs/api.md).
 * Pure C, host-tested in Tests/esp32/test_api_json.c.
 *
 * SSIDs are arbitrary bytes. Valid UTF-8 passes through; any byte that is
 * not part of a valid UTF-8 sequence is written as \u00XX, so the JSON is
 * always valid. The exact bytes are preserved in the sealed files. */

#include "svy_survey.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct {
    char *buf;
    size_t cap;
    size_t len;
    bool overflow;             /* output truncated; buf stays NUL-terminated */
} svy_json_t;

void svy_json_init(svy_json_t *j, char *buf, size_t cap);
void svy_json_raw(svy_json_t *j, const char *s);
void svy_json_printf(svy_json_t *j, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
void svy_json_bytes_str(svy_json_t *j, const uint8_t *bytes, size_t len);
void svy_json_cstr(svy_json_t *j, const char *s);
/* Fixed-point integer as a decimal number, e.g. (504501233, 7) -> 50.4501233. */
void svy_json_fixed(svy_json_t *j, int32_t value, unsigned decimals);
void svy_json_bssid(svy_json_t *j, const uint8_t bssid[6]);
/* Owner key id as a 16-hex-digit string, e.g. "0123456789abcdef". */
void svy_json_kid(svy_json_t *j, const uint8_t kid[8]);
/* [lat,lon] from degrees x 1e7. */
void svy_json_latlon(svy_json_t *j, int32_t lat_e7, int32_t lon_e7);
/* DOP x 100 as a number with 2 decimals, or null for 0xFFFF (unknown). */
void svy_json_dop(svy_json_t *j, uint16_t centi);
/* One AP object as in GET /api/live/aps. */
void svy_json_ap(svy_json_t *j, const svy_ap_t *ap);

/* Standard base64 (RFC 4648, padding required). Returns the decoded length,
 * or SIZE_MAX on bad input or insufficient capacity. */
size_t svy_base64_decode(const char *in, size_t in_len, uint8_t *out, size_t cap);
/* Returns the encoded length (NUL-terminated), or SIZE_MAX if cap is short. */
size_t svy_base64_encode(const uint8_t *in, size_t len, char *out, size_t cap);

#endif /* SVY_API_JSON_H */

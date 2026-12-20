#ifndef SVY_API_H
#define SVY_API_H

/* Device API (docs/api.md), independent of the transport. A request is the
 * REQ frame payload of docs/link-protocol.md: "<METHOD> <PATH>\n" followed by
 * an optional JSON body. The answer goes to an output sink as a head (status,
 * kind, length), body bytes and an end marker, which the USB link turns into
 * RESP_HEAD / RESP_DATA / RESP_END frames.
 *
 * Every control path calls svy_app_*; the API holds no state of its own.
 * Not reentrant: one caller (the USB link task) at a time, because handlers
 * use static buffers (no heap in the request path besides cJSON parsing of
 * request bodies of at most 1 KB).
 *
 * Failure behaviour: handler errors produce JSON errors and never stop the
 * scanner or recorder. A sink error (host gone) or a file read error in a
 * download aborts the response without an end marker. */

#include "svy_api_json.h"
#include "svy_app.h"

#include "esp_err.h"

#include <stddef.h>
#include <stdint.h>

#define SVY_API_BODY_MAX 1024u
#define SVY_API_STATUS_JSON_MAX 2048u

typedef enum {
    SVY_API_KIND_JSON = 0,
    SVY_API_KIND_BINARY = 1,
} svy_api_kind_t;

#define SVY_API_LEN_UNKNOWN 0xFFFFFFFFu

typedef struct svy_api_out {
    esp_err_t (*head)(struct svy_api_out *out, uint16_t status, svy_api_kind_t kind, uint32_t total);
    esp_err_t (*data)(struct svy_api_out *out, const void *bytes, size_t len);
    esp_err_t (*end)(struct svy_api_out *out);
    void *ctx;
} svy_api_out_t;

/* Allocates the AP page buffer (PSRAM, once). Call before svy_api_handle. On
 * failure GET /api/live/aps answers 503; everything else works. */
esp_err_t svy_api_init(void);

/* Handles one request. Always ends with out->end() unless the sink or a
 * session file read failed. */
void svy_api_handle(const char *req, size_t len, svy_api_out_t *out);

/* The GET /api/status JSON (also pushed as EVT_STATUS). */
void svy_api_status_json(const svy_status_t *st, svy_json_t *j);

#endif /* SVY_API_H */

#ifndef SVY_CONFIG_H
#define SVY_CONFIG_H

/* Persistent configuration in NVS namespace "svy", one key per field (no raw
 * struct blobs, so adding a field never breaks stored data). Missing keys
 * fall back to compiled defaults; invalid stored values are replaced by the
 * defaults and logged.
 *
 * Also stores the owner's public key (65 B SEC1) and the session counter.
 * Thread-safe. With NVS encryption enabled (phase 6, docs/crypto.md) all of
 * it is encrypted at rest. */

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_CFG_CHANNEL_MASK_ALL 0x3FFEu   /* bits 1..SVY_CHANNEL_MAX (13) */
#define SVY_CFG_DWELL_MIN_MS 50u
#define SVY_CFG_DWELL_MAX_MS 1500u
#define SVY_CFG_DWELL_DEFAULT_MS 120u
#define SVY_CFG_PASSKEY_MAX 999999u        /* six digits */
#define SVY_CFG_OWNER_PUB_LEN 65u          /* = SVY_SEAL_PUB_LEN (asserted in svy_app.c) */

typedef struct {
    bool scan_active;                      /* false = passive (default) */
    uint16_t dwell_ms;                     /* SVY_CFG_DWELL_MIN_MS..MAX_MS */
    uint16_t channel_mask;                 /* bit n = channel n, 1..13 */
    bool adaptive;                         /* busy channels more often; default off */
    bool autostart;
    uint32_t ble_passkey;                  /* 0..SVY_CFG_PASSKEY_MAX */
} svy_config_t;

/* nvs_flash_init (erasing an incompatible NVS) and load. */
esp_err_t svy_config_init(void);

void svy_config_defaults(svy_config_t *cfg);
void svy_config_get(svy_config_t *out);
bool svy_config_validate(const svy_config_t *cfg);
/* Validates and persists. ESP_ERR_INVALID_ARG on a bad field. */
esp_err_t svy_config_set(const svy_config_t *cfg);

esp_err_t svy_config_get_owner_pub(uint8_t pub[SVY_CFG_OWNER_PUB_LEN]);   /* ESP_ERR_NOT_FOUND if unset */
esp_err_t svy_config_set_owner_pub(const uint8_t pub[SVY_CFG_OWNER_PUB_LEN]);

/* Returns a new id and persists the counter before returning, so a power
 * cut never reuses an id. An NVS read error is returned, never taken as "no
 * counter yet": restarting at 1 would collide with stored files. */
esp_err_t svy_config_next_session_id(uint32_t *id);
/* Raises the session counter to at least `floor`. Called at boot with
 * (highest id on storage + 1): after NVS is erased (incompatible layout, or
 * enabling NVS encryption) the counter would otherwise restart at 1 and
 * collide with files already on the partition. */
esp_err_t svy_config_ensure_session_floor(uint32_t floor);

#endif /* SVY_CONFIG_H */

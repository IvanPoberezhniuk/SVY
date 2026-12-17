#ifndef SVY_SEAL_H
#define SVY_SEAL_H

/* Session sealing with the PSA Crypto API (docs/session-format.md):
 * ephemeral P-256 ECDH with the owner's public key -> HKDF-SHA256 ->
 * AES-256-GCM per chunk.
 *
 * Key lifetime: the ephemeral private key is destroyed inside
 * svy_seal_begin right after the agreement; the AES key is a volatile PSA
 * key destroyed by svy_seal_end (also on every error path). Nothing secret
 * is ever written to flash.
 *
 * Not thread-safe; the recorder in svy_app serialises access. */

#include "svy_seal_format.h"

#include "esp_err.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* Output buffer size for one sealed chunk: frame + max plaintext + tag. */
#define SVY_SEAL_CHUNK_OUT_MAX (SVY_SEAL_FRAME_LEN + SVY_SEAL_CHUNK_MAX + SVY_SEAL_TAG_LEN)

typedef struct {
    uint32_t aes_key;                      /* psa_key_id_t, 0 = none */
    uint32_t chunk_index;
    bool open;
    uint8_t header[SVY_SEAL_HEADER_LEN];
} svy_seal_ctx_t;

esp_err_t svy_seal_init(void);

/* fixed_eph_priv / fixed_salt: NULL in normal use. Only the self-test passes
 * the vector values to reproduce Tests/vectors byte for byte. */
esp_err_t svy_seal_begin(svy_seal_ctx_t *ctx, const uint8_t owner_pub[SVY_SEAL_PUB_LEN],
                         uint32_t session_id, uint32_t created_unix,
                         const uint8_t *fixed_eph_priv, const uint8_t *fixed_salt);

/* Seals one chunk into out: u32 frame | ciphertext | tag. len must be a
 * multiple of SVY_RECORD_SIZE and <= SVY_SEAL_CHUNK_MAX (0 only if final). */
esp_err_t svy_seal_chunk(svy_seal_ctx_t *ctx, const uint8_t *plaintext, uint32_t len, bool final,
                         uint8_t *out, size_t out_capacity, size_t *out_len);

void svy_seal_end(svy_seal_ctx_t *ctx);

esp_err_t svy_seal_key_id(const uint8_t owner_pub[SVY_SEAL_PUB_LEN], uint8_t kid[SVY_SEAL_KID_LEN]);

/* True if pub is a valid uncompressed P-256 point. */
bool svy_seal_pub_is_valid(const uint8_t pub[SVY_SEAL_PUB_LEN]);

/* Reproduces Tests/vectors chunk 0 with the fixed vector keys. */
esp_err_t svy_seal_selftest(void);

#endif /* SVY_SEAL_H */

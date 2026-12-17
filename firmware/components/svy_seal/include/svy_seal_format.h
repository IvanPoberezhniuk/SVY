#ifndef SVY_SEAL_FORMAT_H
#define SVY_SEAL_FORMAT_H

/* Byte-level framing of the sealed session file (docs/session-format.md):
 * header, chunk frame word, GCM nonce, AAD and HKDF info. No crypto here:
 * svy_seal_psa.c does ECDH/HKDF/GCM with these bytes.
 *
 * Pure C, host-tested against Tests/vectors (Tests/esp32/test_seal_format.c),
 * which tools/svy.py generates; the same vectors drive the Python and JS
 * readers. */

#include "svy_record.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_SEAL_MAGIC "SVY1"
#define SVY_SEAL_VERSION 1u
#define SVY_SEAL_HEADER_LEN 112u
#define SVY_SEAL_PUB_LEN 65u            /* SEC1 uncompressed P-256 */
#define SVY_SEAL_SALT_LEN 16u
#define SVY_SEAL_KID_LEN 8u
#define SVY_SEAL_KEY_LEN 32u
#define SVY_SEAL_NONCE_LEN 12u
#define SVY_SEAL_TAG_LEN 16u
#define SVY_SEAL_FRAME_LEN 4u
#define SVY_SEAL_CHUNK_RECORDS 51u
#define SVY_SEAL_CHUNK_MAX (SVY_SEAL_CHUNK_RECORDS * SVY_RECORD_SIZE)   /* 4080 */
#define SVY_SEAL_FLAG_FINAL 0x01u       /* frame bits 24..31 */
#define SVY_SEAL_AAD_LEN (SVY_SEAL_HEADER_LEN + 8u)
#define SVY_SEAL_INFO_PREFIX "SVY1 session"
#define SVY_SEAL_INFO_LEN (12u + 2u * SVY_SEAL_PUB_LEN)

_Static_assert(SVY_SEAL_CHUNK_MAX == 4080u, "chunk plaintext limit");
_Static_assert(SVY_SEAL_CHUNK_MAX < (1u << 24), "length fits the frame word");

typedef struct {
    uint32_t session_id;
    uint32_t created_unix;
    uint8_t eph_pub[SVY_SEAL_PUB_LEN];
    uint8_t salt[SVY_SEAL_SALT_LEN];
    uint8_t key_id[SVY_SEAL_KID_LEN];
} svy_seal_header_t;

void svy_seal_header_encode(const svy_seal_header_t *h, uint8_t out[SVY_SEAL_HEADER_LEN]);
/* False on bad magic, version, header_len or record_size. */
bool svy_seal_header_decode(const uint8_t in[SVY_SEAL_HEADER_LEN], svy_seal_header_t *h);

uint32_t svy_seal_frame(uint32_t plaintext_len, bool final);
uint32_t svy_seal_frame_len(uint32_t frame);
bool svy_seal_frame_is_final(uint32_t frame);

void svy_seal_nonce(uint64_t chunk_index, uint8_t out[SVY_SEAL_NONCE_LEN]);
void svy_seal_aad(const uint8_t header[SVY_SEAL_HEADER_LEN], uint32_t chunk_index,
                  uint32_t frame, uint8_t out[SVY_SEAL_AAD_LEN]);
void svy_seal_info(const uint8_t eph_pub[SVY_SEAL_PUB_LEN],
                   const uint8_t owner_pub[SVY_SEAL_PUB_LEN], uint8_t out[SVY_SEAL_INFO_LEN]);

/* key_id = first 8 bytes of SHA-256(owner_pub); the caller hashes. */
void svy_seal_key_id_from_sha256(const uint8_t sha256_of_owner_pub[32], uint8_t out[SVY_SEAL_KID_LEN]);

#endif /* SVY_SEAL_FORMAT_H */

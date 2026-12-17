#include "svy_seal_format.h"

#include "svy_le.h"

#include <string.h>

/* Header offsets, docs/session-format.md. */
enum {
    H_MAGIC = 0,
    H_VERSION = 4,
    H_HEADER_LEN = 6,
    H_SESSION = 8,
    H_CREATED = 12,
    H_EPH_PUB = 16,
    H_SALT = 81,
    H_KID = 97,
    H_RECORD_SIZE = 105,
    H_RESERVED = 106,
    H_END = 112,
};

_Static_assert(H_SALT == H_EPH_PUB + SVY_SEAL_PUB_LEN, "header layout");
_Static_assert(H_KID == H_SALT + SVY_SEAL_SALT_LEN, "header layout");
_Static_assert(H_END == SVY_SEAL_HEADER_LEN, "header is 112 bytes");

void svy_seal_header_encode(const svy_seal_header_t *h, uint8_t out[SVY_SEAL_HEADER_LEN])
{
    memset(out, 0, SVY_SEAL_HEADER_LEN);
    memcpy(&out[H_MAGIC], SVY_SEAL_MAGIC, 4u);
    svy_le_put_u16(&out[H_VERSION], (uint16_t)SVY_SEAL_VERSION);
    svy_le_put_u16(&out[H_HEADER_LEN], (uint16_t)SVY_SEAL_HEADER_LEN);
    svy_le_put_u32(&out[H_SESSION], h->session_id);
    svy_le_put_u32(&out[H_CREATED], h->created_unix);
    memcpy(&out[H_EPH_PUB], h->eph_pub, SVY_SEAL_PUB_LEN);
    memcpy(&out[H_SALT], h->salt, SVY_SEAL_SALT_LEN);
    memcpy(&out[H_KID], h->key_id, SVY_SEAL_KID_LEN);
    out[H_RECORD_SIZE] = (uint8_t)SVY_RECORD_SIZE;
}

bool svy_seal_header_decode(const uint8_t in[SVY_SEAL_HEADER_LEN], svy_seal_header_t *h)
{
    if (memcmp(&in[H_MAGIC], SVY_SEAL_MAGIC, 4u) != 0 ||
        svy_le_get_u16(&in[H_VERSION]) != SVY_SEAL_VERSION ||
        svy_le_get_u16(&in[H_HEADER_LEN]) != SVY_SEAL_HEADER_LEN ||
        in[H_RECORD_SIZE] != SVY_RECORD_SIZE) {
        return false;
    }
    h->session_id = svy_le_get_u32(&in[H_SESSION]);
    h->created_unix = svy_le_get_u32(&in[H_CREATED]);
    memcpy(h->eph_pub, &in[H_EPH_PUB], SVY_SEAL_PUB_LEN);
    memcpy(h->salt, &in[H_SALT], SVY_SEAL_SALT_LEN);
    memcpy(h->key_id, &in[H_KID], SVY_SEAL_KID_LEN);
    return true;
}

uint32_t svy_seal_frame(uint32_t plaintext_len, bool final)
{
    return (plaintext_len & 0x00FFFFFFu) | (final ? ((uint32_t)SVY_SEAL_FLAG_FINAL << 24) : 0u);
}

uint32_t svy_seal_frame_len(uint32_t frame)
{
    return frame & 0x00FFFFFFu;
}

bool svy_seal_frame_is_final(uint32_t frame)
{
    return ((frame >> 24) & SVY_SEAL_FLAG_FINAL) != 0u;
}

void svy_seal_nonce(uint64_t chunk_index, uint8_t out[SVY_SEAL_NONCE_LEN])
{
    memset(out, 0, 4u);
    svy_le_put_u64(&out[4], chunk_index);
}

void svy_seal_aad(const uint8_t header[SVY_SEAL_HEADER_LEN], uint32_t chunk_index,
                  uint32_t frame, uint8_t out[SVY_SEAL_AAD_LEN])
{
    memcpy(out, header, SVY_SEAL_HEADER_LEN);
    svy_le_put_u32(&out[SVY_SEAL_HEADER_LEN], chunk_index);
    svy_le_put_u32(&out[SVY_SEAL_HEADER_LEN + 4u], frame);
}

void svy_seal_info(const uint8_t eph_pub[SVY_SEAL_PUB_LEN],
                   const uint8_t owner_pub[SVY_SEAL_PUB_LEN], uint8_t out[SVY_SEAL_INFO_LEN])
{
    memcpy(out, SVY_SEAL_INFO_PREFIX, 12u);
    memcpy(&out[12], eph_pub, SVY_SEAL_PUB_LEN);
    memcpy(&out[12u + SVY_SEAL_PUB_LEN], owner_pub, SVY_SEAL_PUB_LEN);
}

void svy_seal_key_id_from_sha256(const uint8_t sha256_of_owner_pub[32], uint8_t out[SVY_SEAL_KID_LEN])
{
    memcpy(out, sha256_of_owner_pub, SVY_SEAL_KID_LEN);
}

/* Host tests for svy_seal_format.c: the C framing must produce exactly the
 * bytes tools/svy.py produced for Tests/vectors (the same vectors drive the
 * Python and JS readers; the PSA crypto itself is checked on the device by
 * the SVY_SEAL_SELFTEST boot test). */
#include "svy_seal_format.h"

#include "../vectors/v1_vector.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_header_matches_vector(void)
{
    svy_seal_header_t h;
    memset(&h, 0, sizeof(h));
    h.session_id = V1_SESSION_ID;
    h.created_unix = V1_CREATED_UNIX;
    memcpy(h.eph_pub, v1_eph_pub, SVY_SEAL_PUB_LEN);
    memcpy(h.salt, v1_salt, SVY_SEAL_SALT_LEN);
    svy_seal_key_id_from_sha256(v1_owner_pub_sha256, h.key_id);
    assert(memcmp(h.key_id, v1_key_id, SVY_SEAL_KID_LEN) == 0);

    uint8_t header[SVY_SEAL_HEADER_LEN];
    svy_seal_header_encode(&h, header);
    assert(memcmp(header, v1_header, SVY_SEAL_HEADER_LEN) == 0);

    svy_seal_header_t back;
    assert(svy_seal_header_decode(v1_header, &back));
    assert(back.session_id == V1_SESSION_ID && back.created_unix == V1_CREATED_UNIX);
    assert(memcmp(back.eph_pub, v1_eph_pub, SVY_SEAL_PUB_LEN) == 0);

    uint8_t bad[SVY_SEAL_HEADER_LEN];
    memcpy(bad, v1_header, sizeof(bad));
    bad[0] = 'X';
    assert(!svy_seal_header_decode(bad, &back));
    memcpy(bad, v1_header, sizeof(bad));
    bad[105] = 64u;                          /* record_size */
    assert(!svy_seal_header_decode(bad, &back));
}

static void test_frame_nonce_aad(void)
{
    const uint32_t frame0 = svy_seal_frame(V1_FRAME0, false);
    assert(frame0 == V1_FRAME0);
    /* The first chunk's frame word is the first 4 bytes after the header. */
    assert(v1_chunk0_sealed[0] == (uint8_t)V1_FRAME0 && v1_chunk0_sealed[1] == (uint8_t)(V1_FRAME0 >> 8));

    uint8_t aad[SVY_SEAL_AAD_LEN];
    svy_seal_aad(v1_header, 0u, frame0, aad);
    assert(memcmp(aad, v1_aad0, SVY_SEAL_AAD_LEN) == 0);

    uint8_t nonce[SVY_SEAL_NONCE_LEN];
    svy_seal_nonce(1u, nonce);
    assert(memcmp(nonce, v1_nonce1, SVY_SEAL_NONCE_LEN) == 0);

    const uint32_t fin = svy_seal_frame(0u, true);
    assert(svy_seal_frame_is_final(fin) && svy_seal_frame_len(fin) == 0u);
    assert(!svy_seal_frame_is_final(frame0) && svy_seal_frame_len(frame0) == V1_FRAME0);

    uint8_t info[SVY_SEAL_INFO_LEN];
    svy_seal_info(v1_eph_pub, v1_owner_pub, info);
    assert(memcmp(info, "SVY1 session", 12u) == 0);
    assert(memcmp(&info[12], v1_eph_pub, 65u) == 0 && memcmp(&info[77], v1_owner_pub, 65u) == 0);
}

int main(void)
{
    test_header_matches_vector();
    test_frame_nonce_aad();
    puts("all seal format tests passed");
    return 0;
}

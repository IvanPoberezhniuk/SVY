/* Host tests for svy_frame.c (docs/link-protocol.md). */
#include "svy_frame.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

/* docs/link-protocol.md test vector. */
static const uint8_t VEC_WIRE[] = {0x03, 0x01, 0x01, 0x0d, 0x47, 0x45, 0x54, 0x20, 0x2f,
                                   0x70, 0x69, 0x6e, 0x67, 0x0a, 0xa5, 0x76, 0x00};

static void test_crc(void)
{
    assert(svy_crc16_ccitt((const uint8_t *)"123456789", 9u) == 0x29B1u);
}

static void test_vector(void)
{
    uint8_t wire[64];
    const size_t n = svy_frame_encode(0x01u, 0x0001u, (const uint8_t *)"GET /ping\n", 10u, wire, sizeof(wire));
    assert(n == sizeof(VEC_WIRE));
    assert(memcmp(wire, VEC_WIRE, n) == 0);

    uint8_t buf[64];
    svy_frame_decoder_t d;
    svy_frame_decoder_init(&d, buf, sizeof(buf));
    svy_frame_t f;
    int done = 0;
    for (size_t i = 0u; i < n; ++i) {
        if (svy_frame_push(&d, wire[i], &f)) done++;
    }
    assert(done == 1 && f.type == 0x01u && f.id == 1u && f.len == 10u);
    assert(memcmp(f.payload, "GET /ping\n", 10u) == 0);
}

/* Round trips with zeros, runs of 254+ non-zero bytes and the maximum size. */
static void test_round_trips(void)
{
    static uint8_t payload[SVY_FRAME_PAYLOAD_MAX];
    static uint8_t wire[SVY_FRAME_WIRE_MAX];
    static uint8_t buf[SVY_FRAME_WIRE_MAX];
    const size_t sizes[] = {0u, 1u, 252u, 253u, 254u, 255u, 507u, 508u, 1000u, SVY_FRAME_PAYLOAD_MAX};
    for (unsigned pattern = 0u; pattern < 3u; ++pattern) {
        for (size_t s = 0u; s < sizeof(sizes) / sizeof(sizes[0]); ++s) {
            const size_t len = sizes[s];
            for (size_t i = 0u; i < len; ++i) {
                payload[i] = pattern == 0u ? 0u : pattern == 1u ? (uint8_t)(i % 255u + 1u) : (uint8_t)(i * 7u);
            }
            const size_t n = svy_frame_encode(0x03u, 0xBEEFu, payload, len, wire, sizeof(wire));
            assert(n > 0u && n <= SVY_FRAME_WIRE_MAX);
            for (size_t i = 0u; i + 1u < n; ++i) assert(wire[i] != 0u);
            assert(wire[n - 1u] == 0u);

            svy_frame_decoder_t d;
            svy_frame_decoder_init(&d, buf, sizeof(buf));
            svy_frame_t f;
            bool got = false;
            for (size_t i = 0u; i < n; ++i) got = svy_frame_push(&d, wire[i], &f) || got;
            assert(got && f.type == 0x03u && f.id == 0xBEEFu && f.len == len);
            assert(len == 0u || memcmp(f.payload, payload, len) == 0);
        }
    }
    assert(svy_frame_encode(1u, 1u, payload, SVY_FRAME_PAYLOAD_MAX + 1u, wire, sizeof(wire)) == 0u);
    assert(svy_frame_encode(1u, 1u, payload, 100u, wire, 50u) == 0u);
}

static void test_errors_and_resync(void)
{
    uint8_t buf[64];
    svy_frame_decoder_t d;
    svy_frame_decoder_init(&d, buf, sizeof(buf));
    svy_frame_t f;

    /* ROM boot text, then a corrupted frame, then the valid one. */
    const char *junk = "ESP-ROM:esp32s3-20210327\r\n";
    for (const char *p = junk; *p; ++p) assert(!svy_frame_push(&d, (uint8_t)*p, &f));
    uint8_t bad[sizeof(VEC_WIRE)];
    memcpy(bad, VEC_WIRE, sizeof(bad));
    bad[6] ^= 0x01u;
    for (size_t i = 0u; i < sizeof(bad); ++i) assert(!svy_frame_push(&d, bad[i], &f));
    const uint32_t errs = d.errors;
    assert(errs == 1u);   /* junk + corrupted frame form one bad frame up to the 0x00 */
    bool got = false;
    for (size_t i = 0u; i < sizeof(VEC_WIRE); ++i) got = svy_frame_push(&d, VEC_WIRE[i], &f) || got;
    assert(got && d.frames == 1u);

    /* Empty frames are ignored silently. */
    assert(!svy_frame_push(&d, 0u, &f) && d.errors == errs);

    /* Overlong frame: dropped, counted, next one decodes. */
    for (int i = 0; i < 100; ++i) assert(!svy_frame_push(&d, 0x55u, &f));
    assert(!svy_frame_push(&d, 0u, &f) && d.errors == errs + 1u);
    got = false;
    for (size_t i = 0u; i < sizeof(VEC_WIRE); ++i) got = svy_frame_push(&d, VEC_WIRE[i], &f) || got;
    assert(got && d.frames == 2u);

    /* Too short after decoding (< 5 bytes). */
    const uint8_t tiny[] = {0x03u, 0x01u, 0x01u, 0x00u};
    for (size_t i = 0u; i < sizeof(tiny); ++i) assert(!svy_frame_push(&d, tiny[i], &f));
    assert(d.errors == errs + 2u);
}

int main(void)
{
    test_crc();
    test_vector();
    test_round_trips();
    test_errors_and_resync();
    puts("test_frame: OK");
    return 0;
}

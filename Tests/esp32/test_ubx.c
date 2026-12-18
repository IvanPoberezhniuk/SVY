/* Host tests for svy_ubx.c (UBX-CFG-VALSET frames for the M10 GPS). */
#include "svy_ubx.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static uint32_t get_le(const uint8_t *p, size_t n)
{
    uint32_t v = 0u;
    for (size_t i = 0u; i < n; ++i) {
        v |= (uint32_t)p[i] << (8u * i);
    }
    return v;
}

/* Value of `key` in a VALSET frame, or -1 when absent. */
static long find_value(const uint8_t *f, size_t len, uint32_t key)
{
    size_t i = 10u;                              /* sync2 class id len2 + 4 header */
    while (i + 4u <= len - 2u) {
        const uint32_t k = get_le(&f[i], 4u);
        const size_t vs = svy_ubx_value_size(k);
        assert(vs > 0u);
        if (k == key) {
            return (long)get_le(&f[i + 4u], vs);
        }
        i += 4u + vs;
    }
    return -1;
}

int main(void)
{
    assert(svy_ubx_value_size(SVY_UBX_KEY_RATE_MEAS) == 2u);
    assert(svy_ubx_value_size(SVY_UBX_KEY_UART1OUTPROT_UBX) == 1u);
    assert(svy_ubx_value_size(SVY_UBX_KEY_MSGOUT_GSV_UART1) == 1u);
    assert(svy_ubx_value_size(0x00000001u) == 0u);

    /* CFG-RATE-MEAS = 100 ms in RAM. The checksum follows the published
     * frame B5 62 06 8A 0A 00 01 01 00 00 01 00 21 30 64 00 52 C3 (version 1);
     * with version 0 every running sum drops by one: 51 B9. */
    const svy_ubx_kv_t rate = {SVY_UBX_KEY_RATE_MEAS, 100u};
    uint8_t f[SVY_UBX_CONFIG_FRAME_MAX];
    const uint8_t expect[] = {0xB5, 0x62, 0x06, 0x8A, 0x0A, 0x00, 0x00, 0x01, 0x00, 0x00,
                              0x01, 0x00, 0x21, 0x30, 0x64, 0x00, 0x51, 0xB9};
    size_t n = svy_ubx_valset(SVY_UBX_LAYER_RAM, &rate, 1u, f, sizeof(f));
    assert(n == sizeof(expect));
    assert(memcmp(f, expect, n) == 0);

    /* Too small a buffer or an unknown size class: nothing built. */
    assert(svy_ubx_valset(SVY_UBX_LAYER_RAM, &rate, 1u, f, sizeof(expect) - 1u) == 0u);
    const svy_ubx_kv_t bad = {0x00000001u, 0u};
    assert(svy_ubx_valset(SVY_UBX_LAYER_RAM, &bad, 1u, f, sizeof(f)) == 0u);

    /* The payload's config frame. */
    n = svy_ubx_gps_config(f, sizeof(f));
    assert(n > 0u && n <= SVY_UBX_CONFIG_FRAME_MAX);
    assert(f[0] == SVY_UBX_SYNC1 && f[1] == SVY_UBX_SYNC2);
    assert(f[2] == SVY_UBX_CLASS_CFG && f[3] == SVY_UBX_ID_VALSET);
    assert(get_le(&f[4], 2u) == n - 8u);
    assert(f[6] == 0u && f[7] == (SVY_UBX_LAYER_RAM | SVY_UBX_LAYER_BBR));
    uint8_t a = 0u, b = 0u;
    for (size_t i = 2u; i < n - 2u; ++i) {
        a = (uint8_t)(a + f[i]);
        b = (uint8_t)(b + a);
    }
    assert(f[n - 2u] == a && f[n - 1u] == b);
    assert(find_value(f, n, SVY_UBX_KEY_RATE_MEAS) == 100);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_GGA_UART1) == 1);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_RMC_UART1) == 1);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_GSA_UART1) == 1);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_GSV_UART1) == 10);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_GLL_UART1) == 0);
    assert(find_value(f, n, SVY_UBX_KEY_MSGOUT_VTG_UART1) == 0);
    assert(find_value(f, n, SVY_UBX_KEY_UART1OUTPROT_NMEA) == 1);
    assert(find_value(f, n, SVY_UBX_KEY_UART1OUTPROT_UBX) == 0);
    assert(svy_ubx_gps_config(f, n - 1u) == 0u);

    puts("test_ubx: OK");
    return 0;
}

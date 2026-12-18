#include "svy_ubx.h"

/* Epochs between two GSV outputs: 10 at 10 Hz = 1 Hz. */
#define GSV_EVERY_EPOCHS 10u
#define MEAS_RATE_MS     100u

static const svy_ubx_kv_t GPS_CONFIG[] = {
    {SVY_UBX_KEY_RATE_MEAS, MEAS_RATE_MS},
    {SVY_UBX_KEY_MSGOUT_GGA_UART1, 1u},
    {SVY_UBX_KEY_MSGOUT_RMC_UART1, 1u},
    {SVY_UBX_KEY_MSGOUT_GSA_UART1, 1u},
    {SVY_UBX_KEY_MSGOUT_GSV_UART1, GSV_EVERY_EPOCHS},
    {SVY_UBX_KEY_MSGOUT_GLL_UART1, 0u},
    {SVY_UBX_KEY_MSGOUT_VTG_UART1, 0u},
    {SVY_UBX_KEY_MSGOUT_GNS_UART1, 0u},
    {SVY_UBX_KEY_MSGOUT_GST_UART1, 0u},
    {SVY_UBX_KEY_MSGOUT_GRS_UART1, 0u},
    {SVY_UBX_KEY_MSGOUT_ZDA_UART1, 0u},
    {SVY_UBX_KEY_UART1OUTPROT_NMEA, 1u},
    /* Last: the module applies the whole message at once, but keeping the
     * protocol switch at the end reads as "everything above, then UBX off". */
    {SVY_UBX_KEY_UART1OUTPROT_UBX, 0u},
};

size_t svy_ubx_value_size(uint32_t key)
{
    switch ((key >> 28) & 0x7u) {
    case 1u: return 1u;          /* L: one bit, sent as a byte */
    case 2u: return 1u;
    case 3u: return 2u;
    case 4u: return 4u;
    case 5u: return 8u;
    default: return 0u;
    }
}

static void put_le(uint8_t *p, uint64_t v, size_t n)
{
    for (size_t i = 0u; i < n; ++i) {
        p[i] = (uint8_t)(v >> (8u * i));
    }
}

size_t svy_ubx_valset(uint8_t layers, const svy_ubx_kv_t *kv, size_t count, uint8_t *out, size_t cap)
{
    size_t payload = 4u;                         /* version, layers, reserved[2] */
    for (size_t i = 0u; i < count; ++i) {
        const size_t vs = svy_ubx_value_size(kv[i].key);
        if (vs == 0u) {
            return 0u;
        }
        payload += 4u + vs;
    }
    const size_t total = 6u + payload + 2u;
    if (out == NULL || total > cap || payload > 0xFFFFu) {
        return 0u;
    }
    out[0] = SVY_UBX_SYNC1;
    out[1] = SVY_UBX_SYNC2;
    out[2] = SVY_UBX_CLASS_CFG;
    out[3] = SVY_UBX_ID_VALSET;
    put_le(&out[4], payload, 2u);
    uint8_t *p = &out[6];
    p[0] = 0u;                                   /* version 0: no transaction */
    p[1] = layers;
    p[2] = 0u;
    p[3] = 0u;
    p += 4;
    for (size_t i = 0u; i < count; ++i) {
        const size_t vs = svy_ubx_value_size(kv[i].key);
        put_le(p, kv[i].key, 4u);
        put_le(p + 4, kv[i].value, vs);
        p += 4u + vs;
    }
    /* 8-bit Fletcher over class, id, length and payload. */
    uint8_t ck_a = 0u, ck_b = 0u;
    for (size_t i = 2u; i < 6u + payload; ++i) {
        ck_a = (uint8_t)(ck_a + out[i]);
        ck_b = (uint8_t)(ck_b + ck_a);
    }
    out[6u + payload] = ck_a;
    out[7u + payload] = ck_b;
    return total;
}

size_t svy_ubx_gps_config(uint8_t *out, size_t cap)
{
    return svy_ubx_valset(SVY_UBX_LAYER_RAM | SVY_UBX_LAYER_BBR, GPS_CONFIG,
                          sizeof(GPS_CONFIG) / sizeof(GPS_CONFIG[0]), out, cap);
}

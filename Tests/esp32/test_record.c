/* Host tests for svy_record.c against the vectors tools/svy.py generates. */
#include "svy_record.h"

#include "../vectors/v1_vector.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_vector_records_decode_and_reencode(void)
{
    const uint8_t *raw[] = {v1_record0, v1_record1, v1_record2, v1_record3, v1_record4};
    for (size_t i = 0; i < sizeof(raw) / sizeof(raw[0]); ++i) {
        svy_record_t rec;
        assert(svy_record_decode(raw[i], &rec));
        assert(rec.seq == i);
        uint8_t again[SVY_RECORD_SIZE];
        svy_record_encode(&rec, again);
        assert(memcmp(again, raw[i], SVY_RECORD_SIZE) == 0);
    }
}

static void test_vector_fields(void)
{
    svy_record_t rec;
    assert(svy_record_decode(v1_record1, &rec));
    assert(rec.type == SVY_REC_OBS);
    assert(rec.flags == (SVY_REC_F_POS_VALID | SVY_REC_F_POS_INTERP | SVY_REC_F_TIME_VALID));
    assert(rec.channel == 6u && rec.rssi == -58 && rec.second == SVY_SECOND_ABOVE);
    assert(rec.unix_s == 1797408000u && rec.ms == 560u);
    assert(rec.auth == SVY_AUTH_WPA2_PSK && rec.cipher == 0x44u && rec.phy == 0x07u);
    assert(rec.lat_e7 == 504501300 && rec.lon_e7 == 305234700 && rec.alt_dm == 1790);
    assert(rec.hdop_centi == 80u && rec.speed_dkmh == 415u && rec.course_cdeg == 8440u);
    assert(rec.sats == 11u && rec.uptime_ms == 60560u);
    const uint8_t bssid[6] = {0xa0, 0xb1, 0xc2, 0xd3, 0xe4, 0xf5};
    assert(memcmp(rec.bssid, bssid, 6u) == 0);
    assert(rec.ssid_len == 10u && memcmp(rec.ssid, "Cafe Wi-Fi", 10u) == 0);

    /* Hidden SSID, and a 32-byte SSID with NUL/0xFF/UTF-8 bytes kept raw. */
    assert(svy_record_decode(v1_record2, &rec));
    assert((rec.flags & SVY_REC_F_HIDDEN_SSID) != 0u && rec.ssid_len == 0u && rec.rssi == -87);
    assert(svy_record_decode(v1_record3, &rec));
    assert(rec.ssid_len == 32u && rec.ssid[5] == 0x00u && rec.ssid[6] == 0xFFu);
}

static void test_encode_clamps_and_rejects(void)
{
    svy_record_t rec;
    memset(&rec, 0, sizeof(rec));
    rec.type = SVY_REC_TRACK;
    rec.ssid_len = 40u;                  /* clamped to 32 */
    rec.lat_e7 = -338688000;
    rec.alt_dm = -123;
    uint8_t raw[SVY_RECORD_SIZE];
    svy_record_encode(&rec, raw);
    assert(raw[14] == 32u);
    svy_record_t back;
    assert(svy_record_decode(raw, &back));
    assert(back.lat_e7 == -338688000 && back.alt_dm == -123);

    raw[0] = 9u;                         /* unknown type */
    assert(!svy_record_decode(raw, &back));
    raw[0] = SVY_REC_OBS;
    raw[14] = 33u;                       /* ssid_len out of range */
    assert(!svy_record_decode(raw, &back));
}

int main(void)
{
    test_vector_records_decode_and_reencode();
    test_vector_fields();
    test_encode_clamps_and_rejects();
    puts("all record tests passed");
    return 0;
}

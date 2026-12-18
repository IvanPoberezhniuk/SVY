/* Host tests for svy_scan_util.c (channel order, fix stamping). */
#include "svy_scan_util.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

#define CH(n) (1u << (n))

int main(void)
{
    const uint16_t all = 0x3FFEu;
    assert(svy_scan_first_channel(all) == 1u);
    assert(svy_scan_next_channel(1u, all) == 2u);
    assert(svy_scan_next_channel(13u, all) == 1u);

    const uint16_t m = (uint16_t)(CH(1) | CH(6) | CH(11));
    assert(svy_scan_first_channel(m) == 1u);
    assert(svy_scan_next_channel(1u, m) == 6u);
    assert(svy_scan_next_channel(6u, m) == 11u);
    assert(svy_scan_next_channel(11u, m) == 1u);
    assert(svy_scan_next_channel(0u, m) == 1u);      /* start of a run */

    const uint16_t one = (uint16_t)CH(13);
    assert(svy_scan_first_channel(one) == 13u);
    assert(svy_scan_next_channel(13u, one) == 13u);  /* single channel: every pass ends a sweep */
    assert(svy_scan_next_channel(5u, 0u) == 1u);     /* empty mask (validated away) */

    svy_record_t rec;
    memset(&rec, 0, sizeof(rec));
    rec.flags = SVY_REC_F_HIDDEN_SSID | SVY_REC_F_ACTIVE_SCAN;
    svy_position_t pos = {0};
    pos.lat_e7 = 504500000;
    pos.lon_e7 = 305200000;
    pos.alt_dm = 1234;
    pos.hdop_centi = 80u;
    pos.sats = 11u;
    pos.flags = SVY_POS_VALID | SVY_POS_INTERP;
    svy_scan_apply_fix(&rec, &pos, true, true, 1700000000u, 250u);
    assert(rec.flags == (SVY_REC_F_HIDDEN_SSID | SVY_REC_F_ACTIVE_SCAN | SVY_REC_F_POS_VALID |
                         SVY_REC_F_POS_INTERP | SVY_REC_F_TIME_VALID));
    assert(rec.lat_e7 == 504500000 && rec.lon_e7 == 305200000 && rec.alt_dm == 1234);
    assert(rec.unix_s == 1700000000u && rec.ms == 250u && rec.sats == 11u);

    svy_scan_apply_fix(&rec, &pos, false, false, 0u, 0u);   /* restamped without a fix */
    assert(rec.flags == (SVY_REC_F_HIDDEN_SSID | SVY_REC_F_ACTIVE_SCAN));
    assert(rec.lat_e7 == 0 && rec.hdop_centi == 0xFFFFu && rec.unix_s == 0u && rec.sats == 0u);

    puts("test_scan_util: OK");
    return 0;
}

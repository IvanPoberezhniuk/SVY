#include "svy_scan_util.h"

/* svy_scan_apply_fix copies position flags into the record unchanged. */
_Static_assert(SVY_POS_VALID == SVY_REC_F_POS_VALID, "position flag values match");
_Static_assert(SVY_POS_INTERP == SVY_REC_F_POS_INTERP, "position flag values match");

uint8_t svy_scan_next_channel(uint8_t current, uint16_t mask)
{
    for (uint8_t i = 1u; i <= SVY_CHANNEL_MAX; ++i) {
        const uint8_t ch = (uint8_t)(((current + i - 1u) % SVY_CHANNEL_MAX) + 1u);
        if ((mask & (1u << ch)) != 0u) {
            return ch;
        }
    }
    return 1u;
}

void svy_scan_apply_fix(svy_record_t *rec, const svy_position_t *pos, bool pos_ok, bool time_ok,
                        uint32_t unix_s, uint16_t unix_ms)
{
    rec->flags &= (uint8_t)~(SVY_REC_F_POS_VALID | SVY_REC_F_POS_INTERP | SVY_REC_F_TIME_VALID);
    rec->unix_s = 0u;
    rec->ms = 0u;
    if (time_ok) {
        rec->flags |= SVY_REC_F_TIME_VALID;
        rec->unix_s = unix_s;
        rec->ms = unix_ms;
    }
    if (pos_ok) {
        rec->flags |= (uint8_t)(pos->flags & (SVY_REC_F_POS_VALID | SVY_REC_F_POS_INTERP));
        rec->lat_e7 = pos->lat_e7;
        rec->lon_e7 = pos->lon_e7;
        rec->alt_dm = pos->alt_dm;
        rec->hdop_centi = pos->hdop_centi;
        rec->speed_dkmh = pos->speed_dkmh;
        rec->course_cdeg = pos->course_cdeg;
        rec->sats = pos->sats;
    } else {
        rec->lat_e7 = 0;
        rec->lon_e7 = 0;
        rec->alt_dm = 0;
        rec->hdop_centi = SVY_DOP_NONE;
        rec->speed_dkmh = 0u;
        rec->course_cdeg = 0u;
        rec->sats = 0u;
    }
}

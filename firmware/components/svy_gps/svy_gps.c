#include "svy_gps.h"

#include <string.h>

void svy_gps_init(svy_gps_t *gps)
{
    if (gps == NULL) {
        return;
    }
    memset(gps, 0, sizeof(*gps));
    svy_nmea_init(&gps->parser);
}

int32_t svy_days_from_civil(int32_t y, uint32_t m, uint32_t d)
{
    y -= m <= 2u ? 1 : 0;
    const int32_t era = (y >= 0 ? y : y - 399) / 400;
    const uint32_t yoe = (uint32_t)(y - era * 400);
    const uint32_t doy = (153u * (m > 2u ? m - 3u : m + 9u) + 2u) / 5u + d - 1u;
    const uint32_t doe = yoe * 365u + yoe / 4u - yoe / 100u + doy;
    return era * 146097 + (int32_t)doe - 719468;
}

void svy_civil_from_days(int32_t days, int32_t *y, uint32_t *m, uint32_t *d)
{
    const int32_t z = days + 719468;
    const int32_t era = (z >= 0 ? z : z - 146096) / 146097;
    const uint32_t doe = (uint32_t)(z - era * 146097);
    const uint32_t yoe = (doe - doe / 1460u + doe / 36524u - doe / 146096u) / 365u;
    const uint32_t doy = doe - (365u * yoe + yoe / 4u - yoe / 100u);
    const uint32_t mp = (5u * doy + 2u) / 153u;
    *d = doy - (153u * mp + 2u) / 5u + 1u;
    *m = mp < 10u ? mp + 3u : mp - 9u;
    *y = (int32_t)yoe + era * 400 + (*m <= 2u ? 1 : 0);
}

uint32_t svy_nmea_to_unix(uint32_t ddmmyy, uint32_t hhmmss)
{
    const uint32_t day = ddmmyy / 10000u;
    const uint32_t month = (ddmmyy / 100u) % 100u;
    const int32_t year = 2000 + (int32_t)(ddmmyy % 100u);
    const int32_t days = svy_days_from_civil(year, month, day);
    const uint32_t secs = (hhmmss / 10000u) * 3600u + ((hhmmss / 100u) % 100u) * 60u + hhmmss % 100u;
    return (uint32_t)days * 86400u + secs;
}

static const svy_fix_t *ring_at(const svy_gps_t *gps, uint32_t index)
{
    return &gps->ring[index % SVY_GPS_RING_LEN];
}

static void push_fix(svy_gps_t *gps, uint32_t now_ms)
{
    const svy_nmea_fix_t *f = &gps->parser.fix;
    svy_fix_t *slot = &gps->ring[gps->ring_count % SVY_GPS_RING_LEN];
    slot->t_ms = now_ms;
    slot->lat_e7 = f->latitude_e7;
    slot->lon_e7 = f->longitude_e7;
    slot->alt_dm = f->altitude_dm;
    slot->hdop_centi = f->hdop_centi;
    slot->speed_dkmh = f->speed_dkmh;
    slot->course_cdeg = f->course_cdeg;
    slot->sats = f->satellites;
    gps->ring_count++;
    gps->lost_after_newest = false;
}

static void update_time_anchor(svy_gps_t *gps, uint32_t now_ms)
{
    const svy_nmea_fix_t *f = &gps->parser.fix;
    /* Only an active RMC: before the first fix the receiver may report an
     * RTC or almanac time that is off. */
    if (!f->rmc_active || !f->has_date) {
        return;
    }
    gps->anchor_ms = now_ms;
    gps->anchor_unix_s = svy_nmea_to_unix(f->date_ddmmyy, f->utc_hhmmss);
    gps->anchor_unix_ms = f->utc_ms;
    gps->time_valid = true;
}

void svy_gps_feed(svy_gps_t *gps, const uint8_t *data, size_t length, uint32_t now_ms)
{
    if (gps == NULL || data == NULL) {
        return;
    }
    for (size_t i = 0u; i < length; ++i) {
        const svy_nmea_event_t event = svy_nmea_push_byte(&gps->parser, data[i]);
        if (event == SVY_NMEA_NONE || event == SVY_NMEA_ERROR) {
            continue;
        }
        gps->ever_valid = true;
        gps->last_valid_ms = now_ms;
        if (event == SVY_NMEA_GGA) {
            /* GGA closes the epoch: position, altitude, sats, HDOP. RMC of
             * the same epoch has already filled speed/course. */
            if (gps->parser.fix.has_fix) {
                push_fix(gps, now_ms);
            } else if (!gps->lost_after_newest) {
                gps->lost_after_newest = true;
                gps->lost_ms = now_ms;
            }
        } else if (event == SVY_NMEA_RMC) {
            update_time_anchor(gps, now_ms);
        } else if (event == SVY_NMEA_GSV || event == SVY_NMEA_GSA) {
            gps->sky_seen = true;
            gps->sky_ms = now_ms;
        }
    }
}

svy_gps_status_t svy_gps_status(const svy_gps_t *gps, uint32_t now_ms)
{
    if (gps == NULL || !gps->ever_valid) {
        return SVY_GPS_NOT_PRESENT;
    }
    /* Unsigned subtraction handles the 49-day millisecond wrap. */
    if ((uint32_t)(now_ms - gps->last_valid_ms) >= SVY_GPS_STALE_MS) {
        return SVY_GPS_STALE;
    }
    return gps->parser.fix.has_fix ? SVY_GPS_FIX : SVY_GPS_NO_FIX;
}

const char *svy_gps_status_name(svy_gps_status_t s)
{
    switch (s) {
    case SVY_GPS_NOT_PRESENT: return "not_present";
    case SVY_GPS_NO_FIX: return "no_fix";
    case SVY_GPS_FIX: return "fix";
    case SVY_GPS_STALE: return "stale";
    }
    return "not_present";
}

static void copy_fix(const svy_fix_t *f, svy_position_t *out)
{
    out->lat_e7 = f->lat_e7;
    out->lon_e7 = f->lon_e7;
    out->alt_dm = f->alt_dm;
    out->hdop_centi = f->hdop_centi;
    out->speed_dkmh = f->speed_dkmh;
    out->course_cdeg = f->course_cdeg;
    out->sats = f->sats;
}

static int32_t lerp_i32(int32_t a, int32_t b, uint32_t num, uint32_t den)
{
    /* int64: (b - a) up to 3.6e9 (lon e7 span) times num <= 1000. */
    return (int32_t)((int64_t)a + ((int64_t)b - (int64_t)a) * (int64_t)num / (int64_t)den);
}

bool svy_gps_position_at(const svy_gps_t *gps, uint32_t t_ms, svy_position_t *out)
{
    if (out == NULL) {
        return false;
    }
    memset(out, 0, sizeof(*out));
    if (gps == NULL || gps->ring_count == 0u) {
        return false;
    }
    const uint32_t count = gps->ring_count < SVY_GPS_RING_LEN ? gps->ring_count : SVY_GPS_RING_LEN;
    const uint32_t newest_index = gps->ring_count - 1u;
    const svy_fix_t *newest = ring_at(gps, newest_index);

    /* Times are compared as signed offsets from the newest fix, so the
     * uptime wrap between ring entries is harmless. */
    const int32_t t_rel = (int32_t)(t_ms - newest->t_ms);
    if (t_rel >= 0) {
        if ((uint32_t)t_rel > SVY_GPS_MAX_HOLD_MS) {
            return false;
        }
        if (gps->lost_after_newest && (int32_t)(t_ms - gps->lost_ms) >= 0) {
            return false;
        }
        copy_fix(newest, out);
        out->flags = SVY_POS_VALID;
        return true;
    }

    /* Walk back to find a <= t < b. */
    for (uint32_t back = 1u; back < count; ++back) {
        const svy_fix_t *a = ring_at(gps, newest_index - back);
        const svy_fix_t *b = ring_at(gps, newest_index - back + 1u);
        const int32_t a_rel = (int32_t)(a->t_ms - newest->t_ms);
        if (a_rel <= t_rel) {
            const uint32_t gap = b->t_ms - a->t_ms;
            if (gap == 0u || gap > SVY_GPS_MAX_INTERP_GAP_MS) {
                return false;
            }
            const uint32_t num = t_ms - a->t_ms;
            copy_fix(num * 2u < gap ? a : b, out);   /* non-position fields: nearest */
            out->lat_e7 = lerp_i32(a->lat_e7, b->lat_e7, num, gap);
            out->lon_e7 = lerp_i32(a->lon_e7, b->lon_e7, num, gap);
            out->alt_dm = lerp_i32(a->alt_dm, b->alt_dm, num, gap);
            out->flags = SVY_POS_VALID | SVY_POS_INTERP;
            return true;
        }
    }
    return false;   /* older than the ring */
}

bool svy_gps_unix_at(const svy_gps_t *gps, uint32_t t_ms, uint32_t *unix_s, uint16_t *ms)
{
    if (gps == NULL || !gps->time_valid || unix_s == NULL || ms == NULL) {
        return false;
    }
    const int32_t delta = (int32_t)(t_ms - gps->anchor_ms);
    if (delta > (int32_t)SVY_GPS_TIME_HOLD_MS || delta < -(int32_t)SVY_GPS_TIME_HOLD_MS) {
        return false;
    }
    const int64_t total_ms = (int64_t)gps->anchor_unix_s * 1000 + gps->anchor_unix_ms + delta;
    *unix_s = (uint32_t)(total_ms / 1000);
    *ms = (uint16_t)(total_ms % 1000);
    return true;
}

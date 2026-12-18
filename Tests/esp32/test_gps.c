/* Host tests for svy_gps.c: status/staleness, fix ring, interpolation and
 * GPS time -> unix time. */
#include "svy_gps.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static const char *sentence(const char *body)
{
    static char out[160];
    uint8_t sum = 0u;
    for (const char *c = body; *c != '\0'; ++c) sum ^= (uint8_t)*c;
    snprintf(out, sizeof(out), "$%s*%02X\r\n", body, sum);
    return out;
}

static void feed(svy_gps_t *gps, const char *body, uint32_t now_ms)
{
    const char *s = sentence(body);
    svy_gps_feed(gps, (const uint8_t *)s, strlen(s), now_ms);
}

/* One 10 Hz epoch: RMC then GGA at the given position (ddmm.mmmmm text). */
static void epoch(svy_gps_t *gps, const char *hhmmss, const char *lat, const char *lon,
                  uint32_t now_ms)
{
    char body[128];
    snprintf(body, sizeof(body), "GNRMC,%s,A,%s,N,%s,E,10.0,90.0,161226,,,A", hhmmss, lat, lon);
    feed(gps, body, now_ms);
    snprintf(body, sizeof(body), "GNGGA,%s,%s,N,%s,E,1,11,0.8,179.0,M,0,M,,", hhmmss, lat, lon);
    feed(gps, body, now_ms);
}

static void test_civil_and_unix(void)
{
    assert(svy_days_from_civil(1970, 1, 1) == 0);
    assert(svy_days_from_civil(2000, 3, 1) == 11017);
    assert(svy_days_from_civil(2000, 2, 29) == 11016);           /* leap day */
    /* 2026-12-16 08:00:00 UTC = 1797408000 (tools/svy.py vector). */
    assert(svy_nmea_to_unix(161226u, 80000u) == 1797408000u);
    /* 2024-02-29 23:59:59 UTC = 1709251199 (leap day, end of day). */
    assert(svy_nmea_to_unix(290224u, 235959u) == 1709251199u);
    /* Two-digit years are 2000..2099: "94" is 2094, not 1994. */
    assert(svy_nmea_to_unix(230394u, 123519u) ==
           (uint32_t)svy_days_from_civil(2094, 3, 23) * 86400u + 12u * 3600u + 35u * 60u + 19u);

    /* civil_from_days is the exact inverse, every day 1900..2200 (both
     * sides of the epoch, leap days, century rules). */
    for (int32_t days = svy_days_from_civil(1900, 1, 1); days <= svy_days_from_civil(2200, 12, 31);
         ++days) {
        int32_t y;
        uint32_t m, d;
        svy_civil_from_days(days, &y, &m, &d);
        assert(m >= 1u && m <= 12u && d >= 1u && d <= 31u);
        assert(svy_days_from_civil(y, m, d) == days);
    }
    int32_t y;
    uint32_t m, d;
    svy_civil_from_days(1797408000 / 86400, &y, &m, &d);
    assert(y == 2026 && m == 12u && d == 16u);
    svy_civil_from_days(svy_days_from_civil(2000, 2, 29), &y, &m, &d);
    assert(y == 2000 && m == 2u && d == 29u);
}

static void test_status_names(void)
{
    assert(strcmp(svy_gps_status_name(SVY_GPS_NOT_PRESENT), "not_present") == 0);
    assert(strcmp(svy_gps_status_name(SVY_GPS_NO_FIX), "no_fix") == 0);
    assert(strcmp(svy_gps_status_name(SVY_GPS_FIX), "fix") == 0);
    assert(strcmp(svy_gps_status_name(SVY_GPS_STALE), "stale") == 0);
    assert(strcmp(svy_gps_status_name((svy_gps_status_t)99), "not_present") == 0);
}

static void test_status_and_staleness(void)
{
    svy_gps_t gps;
    svy_gps_init(&gps);
    assert(svy_gps_status(&gps, 0u) == SVY_GPS_NOT_PRESENT);
    feed(&gps, "GNGGA,,,,,,0,00,99.99,,,,,,", 1000u);
    assert(svy_gps_status(&gps, 1000u) == SVY_GPS_NO_FIX);
    epoch(&gps, "080000.00", "5027.00740", "03031.40740", 1100u);
    assert(svy_gps_status(&gps, 1100u) == SVY_GPS_FIX);
    assert(svy_gps_status(&gps, 1100u + SVY_GPS_STALE_MS - 1u) == SVY_GPS_FIX);
    assert(svy_gps_status(&gps, 1100u + SVY_GPS_STALE_MS) == SVY_GPS_STALE);
}

static void test_interpolation(void)
{
    svy_gps_t gps;
    svy_gps_init(&gps);
    svy_position_t pos;
    assert(!svy_gps_position_at(&gps, 0u, &pos));

    /* 50 deg 27.00000' and 27.00600' (0.0001 deg = 1000 e7 apart). */
    epoch(&gps, "080000.00", "5027.00000", "03031.00000", 10000u);
    epoch(&gps, "080000.10", "5027.00600", "03031.00600", 10100u);
    const int32_t lat_a = 504500000, lat_b = 504501000;

    assert(svy_gps_position_at(&gps, 10050u, &pos));
    assert(pos.flags == (SVY_POS_VALID | SVY_POS_INTERP));
    assert(pos.lat_e7 == (lat_a + lat_b) / 2);
    assert(svy_gps_position_at(&gps, 10025u, &pos) && pos.lat_e7 == lat_a + 250);
    assert(svy_gps_position_at(&gps, 10000u, &pos) && pos.lat_e7 == lat_a);

    /* After the newest fix: held for up to 500 ms, not interpolated. */
    assert(svy_gps_position_at(&gps, 10100u + SVY_GPS_MAX_HOLD_MS, &pos));
    assert(pos.flags == SVY_POS_VALID && pos.lat_e7 == lat_b);
    assert(!svy_gps_position_at(&gps, 10100u + SVY_GPS_MAX_HOLD_MS + 1u, &pos));

    /* Before the oldest fix: nothing. */
    assert(!svy_gps_position_at(&gps, 9999u, &pos));

    /* Fix lost: the hold window ends at the no-fix GGA. */
    feed(&gps, "GNGGA,080000.20,,,,,0,00,99.99,,,,,,", 10200u);
    assert(svy_gps_position_at(&gps, 10150u, &pos));
    assert(!svy_gps_position_at(&gps, 10200u, &pos));

    /* A gap > 1 s between fixes is not interpolated. */
    epoch(&gps, "080002.00", "5027.01200", "03031.01200", 12000u);
    assert(!svy_gps_position_at(&gps, 11000u, &pos));
    assert(svy_gps_position_at(&gps, 12000u, &pos) && pos.flags == SVY_POS_VALID);
}

static void test_ring_wrap_and_uptime_wrap(void)
{
    svy_gps_t gps;
    svy_gps_init(&gps);
    /* Start near the uptime wrap and push more than the ring holds. */
    uint32_t t = 0xFFFFF000u;
    char hhmmss[16];
    for (uint32_t i = 0u; i < SVY_GPS_RING_LEN + 10u; ++i) {
        snprintf(hhmmss, sizeof(hhmmss), "08%02u%02u.%u0", (unsigned)(i / 600u),
                 (unsigned)((i / 10u) % 60u), (unsigned)(i % 10u));
        epoch(&gps, hhmmss, "5027.00000", "03031.00000", t);
        t += 100u;
    }
    svy_position_t pos;
    const uint32_t newest = t - 100u;            /* wrapped past zero */
    assert(newest < 0x1000u);
    assert(svy_gps_position_at(&gps, newest - 50u, &pos));
    assert(pos.flags == (SVY_POS_VALID | SVY_POS_INTERP));
    /* Oldest kept fix is RING_LEN - 1 epochs back. */
    assert(svy_gps_position_at(&gps, newest - (SVY_GPS_RING_LEN - 1u) * 100u, &pos));
    assert(!svy_gps_position_at(&gps, newest - SVY_GPS_RING_LEN * 100u, &pos));
}

static void test_unix_time(void)
{
    svy_gps_t gps;
    svy_gps_init(&gps);
    uint32_t s;
    uint16_t ms;
    assert(!svy_gps_unix_at(&gps, 0u, &s, &ms));
    /* Status V with a date: not trusted yet. */
    feed(&gps, "GNRMC,075959.90,V,,,,,,,161226,,,N", 500u);
    assert(!svy_gps_unix_at(&gps, 500u, &s, &ms));
    epoch(&gps, "080000.00", "5027.00000", "03031.00000", 1000u);
    assert(svy_gps_unix_at(&gps, 1000u, &s, &ms) && s == 1797408000u && ms == 0u);
    assert(svy_gps_unix_at(&gps, 1560u, &s, &ms) && s == 1797408000u && ms == 560u);
    assert(svy_gps_unix_at(&gps, 3250u, &s, &ms) && s == 1797408002u && ms == 250u);
    assert(svy_gps_unix_at(&gps, 900u, &s, &ms) && s == 1797407999u && ms == 900u);
    assert(!svy_gps_unix_at(&gps, 1000u + SVY_GPS_TIME_HOLD_MS + 1u, &s, &ms));
}

int main(void)
{
    test_civil_and_unix();
    test_status_names();
    test_status_and_staleness();
    test_interpolation();
    test_ring_wrap_and_uptime_wrap();
    test_unix_time();
    puts("all GPS tests passed");
    return 0;
}

/* Host tests for the NMEA parser (svy_nmea.c). The first four cases are the
 * UGV parser tests (F:\ugv\controller Tests/esp32/test_nmea.c); the date and
 * millisecond cases cover what SVY added. */
#include "svy_nmea.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static svy_nmea_event_t feed_str(svy_nmea_parser_t *p, const char *s)
{
    svy_nmea_event_t last = SVY_NMEA_NONE;
    for (; *s != '\0'; ++s) {
        const svy_nmea_event_t e = svy_nmea_push_byte(p, (uint8_t)*s);
        if (e != SVY_NMEA_NONE) last = e;
    }
    return last;
}

/* Wraps a body ("GNGGA,...") as "$body*hh\r\n" with a correct checksum. */
static const char *sentence(const char *body)
{
    static char out[160];
    uint8_t sum = 0u;
    for (const char *c = body; *c != '\0'; ++c) sum ^= (uint8_t)*c;
    snprintf(out, sizeof(out), "$%s*%02X\r\n", body, sum);
    return out;
}

static void test_reference_sentences(void)
{
    /* Classic NMEA reference sentences (published checksums 47 / 6A). */
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    assert(feed_str(&p, "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47\r\n")
           == SVY_NMEA_GGA);
    /* 48 deg 07.038' = 48.1173 deg; 11 deg 31.000' = 11.5166667 deg. */
    assert(p.fix.latitude_e7 == 481173000);
    assert(p.fix.longitude_e7 == 115166667);
    assert(p.fix.altitude_dm == 5454);
    assert(p.fix.satellites == 8u && p.fix.fix_quality == 1u);
    assert(p.fix.hdop_centi == 90u);
    assert(p.fix.has_fix && p.fix.has_position);
    assert(p.fix.utc_hhmmss == 123519u);

    assert(feed_str(&p, "$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A\r\n")
           == SVY_NMEA_RMC);
    /* 22.4 kn * 1.852 = 41.48 km/h -> 415 (0.1 km/h); course 84.4 deg. */
    assert(p.fix.speed_dkmh == 415u);
    assert(p.fix.course_cdeg == 8440u);
    assert(p.sentence_count == 2u && p.error_count == 0u);
}

static void test_hemispheres_and_talkers(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    /* M10 multi-GNSS talker "GN"; south/west; below sea level. */
    assert(feed_str(&p, sentence("GNGGA,010203.00,3352.12800,S,15112.55800,W,1,12,0.62,-12.3,M,0,M,,"))
           == SVY_NMEA_GGA);
    /* 33 deg 52.128' = 33.8688 deg; 151 deg 12.558' = 151.2093 deg. */
    assert(p.fix.latitude_e7 == -338688000);
    assert(p.fix.longitude_e7 == -1512093000);
    assert(p.fix.altitude_dm == -123);
    assert(p.fix.satellites == 12u);
}

static void test_no_fix_keeps_last_position(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    /* Indoors at power-up (bench 2026-11-21): empty fields, quality 0. */
    assert(feed_str(&p, sentence("GNGGA,,,,,,0,00,99.99,,,,,,")) == SVY_NMEA_GGA);
    assert(!p.fix.has_fix && !p.fix.has_position);
    assert(feed_str(&p, sentence("GNRMC,,V,,,,,,,,,,N")) == SVY_NMEA_RMC);
    assert(!p.fix.has_fix);

    feed_str(&p, sentence("GNGGA,120000.00,5000.00000,N,03000.00000,E,1,07,1.2,150.0,M,0,M,,"));
    assert(p.fix.has_fix && p.fix.latitude_e7 == 500000000);
    feed_str(&p, sentence("GNGGA,120001.00,,,,,0,00,99.99,,,,,,"));
    assert(!p.fix.has_fix && p.fix.has_position);
    assert(p.fix.latitude_e7 == 500000000);          /* last position kept */
    /* RMC with an empty course keeps the previous course. */
    feed_str(&p, sentence("GNRMC,120002.00,A,5000.00000,N,03000.00000,E,0.010,,211126,,,A"));
    assert(p.fix.has_fix && p.fix.speed_dkmh == 0u);
}

static void test_errors_and_resync(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    /* Wrong checksum. */
    assert(feed_str(&p, "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*48\r\n")
           == SVY_NMEA_ERROR);
    /* Missing checksum. */
    assert(feed_str(&p, "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,\r\n")
           == SVY_NMEA_ERROR);
    assert(!p.fix.has_position);

    /* UBX binary interleaved (sync 0xB5 0x62) aborts the line; the next '$'
     * resynchronises. */
    const uint8_t ubx[] = {'$', 'G', 'N', 0xb5u, 0x62u, 0x01u, 0x07u, 0x5cu, 0x00u};
    for (size_t i = 0; i < sizeof(ubx); ++i) svy_nmea_push_byte(&p, ubx[i]);
    assert(feed_str(&p, sentence("GNGGA,120000.00,5000.00000,N,03000.00000,E,1,07,1.2,150.0,M,0,M,,"))
           == SVY_NMEA_GGA);
    assert(p.fix.has_fix);

    /* Overlong line. */
    svy_nmea_push_byte(&p, '$');
    for (int i = 0; i < 200; ++i) svy_nmea_push_byte(&p, 'A');
    assert(p.error_count >= 4u);
    /* Each rejection is counted by its reason. */
    assert(p.err_checksum == 2u && p.err_binary == 1u && p.err_long == 1u && p.err_format == 0u);
    assert(p.error_count == 4u);

    /* Bad hemisphere / out-of-range minutes rejected as no fix. */
    assert(feed_str(&p, sentence("GNGGA,120000.00,5060.00000,N,03000.00000,E,1,07,1.2,150.0,M,0,M,,"))
           == SVY_NMEA_GGA);
    assert(!p.fix.has_fix);
    assert(p.fix.latitude_e7 == 500000000);

    /* Other sentence types are valid but unused. */
    assert(feed_str(&p, sentence("GNVTG,,T,,M,0.0,N,0.0,K,N")) == SVY_NMEA_OTHER);
}

static void test_time_and_date(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    /* Reference RMC: 23 March 1994, 12:35:19. */
    assert(feed_str(&p, "$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A\r\n")
           == SVY_NMEA_RMC);
    assert(p.fix.has_date && p.fix.date_ddmmyy == 230394u);
    assert(p.fix.rmc_active && p.fix.utc_hhmmss == 123519u && p.fix.utc_ms == 0u);

    /* M10 style: fractional seconds, status V before the first fix. */
    assert(feed_str(&p, sentence("GNRMC,235959.70,V,,,,,,,161226,,,N")) == SVY_NMEA_RMC);
    assert(!p.fix.rmc_active && p.fix.has_date && p.fix.date_ddmmyy == 161226u);
    assert(p.fix.utc_hhmmss == 235959u && p.fix.utc_ms == 700u);

    /* Empty date: has_date false, the last good date stays in the field. */
    assert(feed_str(&p, sentence("GNRMC,000001.00,V,,,,,,,,,,N")) == SVY_NMEA_RMC);
    assert(!p.fix.has_date && p.fix.date_ddmmyy == 161226u);

    /* Impossible date / time are rejected. */
    assert(feed_str(&p, sentence("GNRMC,250000.00,A,5000.00000,N,03000.00000,E,0.0,,320126,,,A"))
           == SVY_NMEA_RMC);
    assert(!p.fix.has_date);
    assert(p.fix.utc_hhmmss == 1u);     /* 25:00:00 ignored, previous kept */

    /* GGA time with milliseconds. */
    feed_str(&p, sentence("GNGGA,101112.25,5000.00000,N,03000.00000,E,1,07,1.2,150.0,M,0,M,,"));
    assert(p.fix.utc_hhmmss == 101112u && p.fix.utc_ms == 250u);
}

static const svy_nmea_sat_t *find_sat(const svy_nmea_sky_t *sky, uint8_t system, uint16_t prn)
{
    for (uint8_t i = 0u; i < sky->count; ++i) {
        if (sky->sats[i].system == system && sky->sats[i].prn == prn) return &sky->sats[i];
    }
    return NULL;
}

static void test_gsv(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    /* minmea reference: 3 messages, 11 satellites, last one half empty. */
    assert(feed_str(&p, "$GPGSV,3,1,11,03,03,111,00,04,15,270,00,06,01,010,00,13,06,292,00*74\r\n")
           == SVY_NMEA_GSV);
    assert(p.sky.count == 4u);
    feed_str(&p, sentence("GPGSV,3,2,11,14,25,170,00,16,57,208,39,18,67,296,40,19,40,246,00"));
    assert(feed_str(&p, "$GPGSV,3,3,11,22,42,067,42,24,14,311,43,27,05,244,00,,,,*4D\r\n") == SVY_NMEA_GSV);
    assert(p.sky.count == 11u);
    const svy_nmea_sat_t *s = find_sat(&p.sky, SVY_GNSS_GPS, 22u);
    assert(s != NULL && s->elevation_deg == 42 && s->azimuth_deg == 67u && s->cno_dbhz == 42u);
    s = find_sat(&p.sky, SVY_GNSS_GPS, 3u);
    assert(s != NULL && s->cno_dbhz == 0u);       /* 00 = not tracked */

    /* NMEA 4.10+: signal ID last, empty C/N0, decimal C/N0, other talkers. */
    assert(feed_str(&p, sentence("GLGSV,1,1,02,65,30,045,,66,10,,31.5,1")) == SVY_NMEA_GSV);
    s = find_sat(&p.sky, SVY_GNSS_GLONASS, 65u);
    assert(s != NULL && s->cno_dbhz == 0u && s->signal_id == 1u);
    s = find_sat(&p.sky, SVY_GNSS_GLONASS, 66u);
    assert(s != NULL && s->azimuth_deg == SVY_SAT_NO_AZIMUTH && s->cno_dbhz == 31u);
    feed_str(&p, sentence("GAGSV,1,1,01,05,,,22,7"));
    s = find_sat(&p.sky, SVY_GNSS_GALILEO, 5u);
    assert(s != NULL && s->elevation_deg == SVY_SAT_NO_ELEVATION && s->cno_dbhz == 22u && s->signal_id == 7u);
    assert(p.sky.count == 14u);

    /* A new first message replaces only its own group; none in view empties it. */
    feed_str(&p, sentence("GPGSV,1,1,01,10,50,100,35"));
    assert(p.sky.count == 4u && find_sat(&p.sky, SVY_GNSS_GPS, 22u) == NULL);
    feed_str(&p, sentence("GLGSV,1,1,00,1"));
    assert(p.sky.count == 2u && find_sat(&p.sky, SVY_GNSS_GLONASS, 65u) == NULL);

    /* Message 1 lost: message 2 of the next cycle updates, never duplicates. */
    feed_str(&p, sentence("GPGSV,2,1,05,10,50,100,35,11,40,200,30,12,30,300,25,13,20,040,20,1"));
    feed_str(&p, sentence("GPGSV,2,2,05,14,10,010,15,1"));
    assert(p.sky.count == 7u);
    feed_str(&p, sentence("GPGSV,2,2,05,14,12,012,18,1"));    /* next cycle, no message 1 */
    assert(p.sky.count == 7u);
    s = find_sat(&p.sky, SVY_GNSS_GPS, 14u);
    assert(s != NULL && s->elevation_deg == 12 && s->cno_dbhz == 18u);
    feed_str(&p, sentence("GPGSV,1,1,00,1"));                    /* group empty again */
    assert(p.sky.count == 2u);

    /* Malformed counts are errors and change nothing. */
    const uint32_t errors = p.error_count;
    assert(feed_str(&p, sentence("GPGSV,1,2,01,10,50,100,35")) == SVY_NMEA_ERROR);
    assert(feed_str(&p, sentence("GPGSV,1,1,01,10,50")) == SVY_NMEA_ERROR);
    assert(p.error_count == errors + 2u && p.sky.count == 2u);
    assert(p.err_format == 2u && strcmp(p.last_bad, "GPGSV,1,1,01,10,50") == 0);
}

static void test_gsv_overflow(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    char body[128];
    /* 20 messages x 4 = 80 satellites > SVY_NMEA_SKY_MAX. */
    for (int m = 1; m <= 20; ++m) {
        snprintf(body, sizeof(body), "GBGSV,20,%d,80,%d,10,010,20,%d,10,010,20,%d,10,010,20,%d,10,010,20,1",
                 m, m * 4, m * 4 + 1, m * 4 + 2, m * 4 + 3);
        assert(feed_str(&p, sentence(body)) == SVY_NMEA_GSV);
    }
    assert(p.sky.count == SVY_NMEA_SKY_MAX && p.sky.dropped == 80u - SVY_NMEA_SKY_MAX);
}

static void test_gsa(void)
{
    svy_nmea_parser_t p;
    svy_nmea_init(&p);
    assert(p.sky.fix_mode == 0u && p.sky.pdop_centi == 0xFFFFu);

    /* u-blox NMEA 4.11: one GSA per constellation with the system ID. */
    assert(feed_str(&p, sentence("GNGSA,A,3,10,16,18,,,,,,,,,,1.94,1.02,1.65,1")) == SVY_NMEA_GSA);
    feed_str(&p, sentence("GNGSA,A,3,05,,,,,,,,,,,,1.94,1.02,1.65,3"));
    assert(p.sky.fix_mode == 3u && p.sky.pdop_centi == 194u && p.sky.vdop_centi == 165u);
    assert(p.sky.used_count == 4u);
    assert(svy_nmea_sat_used(&p.sky, SVY_GNSS_GPS, 16u));
    assert(svy_nmea_sat_used(&p.sky, SVY_GNSS_GALILEO, 5u));
    assert(!svy_nmea_sat_used(&p.sky, SVY_GNSS_GPS, 5u));

    /* Another sentence in between: the next GSA run starts a new set. */
    feed_str(&p, sentence("GNGGA,101112.00,5000.00000,N,03000.00000,E,1,07,1.2,150.0,M,0,M,,"));
    feed_str(&p, sentence("GNGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99,1"));
    assert(p.sky.used_count == 0u && p.sky.fix_mode == 1u && p.sky.pdop_centi == 9999u);

    /* Old NMEA: no system field; GN PRNs 65..96 are GLONASS, GP talker is GPS. */
    feed_str(&p, sentence("GPGGA,1,,,,,0,00,,,M,,M,,"));
    feed_str(&p, sentence("GNGSA,A,2,07,70,,,,,,,,,,,2.5,2.0,1.5"));
    assert(p.sky.fix_mode == 2u && p.sky.pdop_centi == 250u);
    assert(svy_nmea_sat_used(&p.sky, SVY_GNSS_GPS, 7u));
    assert(svy_nmea_sat_used(&p.sky, SVY_GNSS_GLONASS, 70u));

    assert(feed_str(&p, sentence("GNGSA,A,7,,,,,,,,,,,,,1,1,1")) == SVY_NMEA_ERROR);
    assert(feed_str(&p, sentence("GNGSA,A,3,01")) == SVY_NMEA_ERROR);
}

int main(void)
{
    test_reference_sentences();
    test_hemispheres_and_talkers();
    test_no_fix_keeps_last_position();
    test_errors_and_resync();
    test_time_and_date();
    test_gsv();
    test_gsv_overflow();
    test_gsa();
    puts("all NMEA tests passed");
    return 0;
}

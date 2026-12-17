#ifndef SVY_NMEA_H
#define SVY_NMEA_H

/* NMEA 0183 parser for the HGLRC M100-5883 (u-blox M10 class) GPS.
 *
 * Framing (byte feed, '$' resync, checksum, UBX rejection) is ported from
 * the UGV AUX node (F:\ugv\controller ugv_nmea.c). Field parsing uses minmea
 * (components/minmea, minmea_scan only), whose fixed-point minmea_float keeps
 * this integer-only. On top of the UGV parser: RMC date and the fractional
 * part of the UTC time, because the survey log needs absolute timestamps.
 *
 * Pure C, no ESP-IDF and no floating point, so it runs in the host tests
 * (Tests/esp32/test_nmea.c). Feed raw UART bytes one at a time; GGA and RMC
 * sentences from any talker (GP, GN, GL, GA, GB, GQ) update `fix`.
 *
 * Measured on the bench (2026-11-21): the module streams NMEA *and* UBX at
 * 115200 baud. UBX binary bytes are non-printable, so any byte outside
 * printable ASCII aborts the current line; the parser resynchronises on the
 * next '$'. Sentences without a valid "*hh" checksum are rejected. */

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* NMEA caps a sentence at 82 characters; leave headroom for vendor ones. */
#define SVY_NMEA_LINE_MAX 100u

typedef struct {
    int32_t latitude_e7;       /* deg * 1e7, + = north */
    int32_t longitude_e7;      /* deg * 1e7, + = east */
    int32_t altitude_dm;       /* metres above MSL * 10 (GGA) */
    uint16_t speed_dkmh;       /* km/h * 10 (RMC) */
    uint16_t course_cdeg;      /* deg * 100, 0..35999 (RMC, empty = unchanged) */
    uint16_t hdop_centi;       /* HDOP * 100 (GGA), 0xFFFF = unknown */
    uint8_t satellites;        /* in use (GGA) */
    uint8_t fix_quality;       /* GGA field 6: 0 = none, 1 = GPS, 2 = DGPS, ... */
    bool has_fix;              /* last GGA/RMC said the fix is valid */
    bool has_position;         /* at least one valid fix since init */
    uint32_t utc_hhmmss;       /* from the last sentence, e.g. 123519 */
    uint16_t utc_ms;           /* fractional seconds of utc_hhmmss, 0..999 */
    uint32_t date_ddmmyy;      /* RMC field 9, e.g. 161226; valid if has_date */
    bool has_date;             /* last RMC carried a plausible date */
    bool rmc_active;           /* last RMC status was 'A' (time+date trustworthy) */
} svy_nmea_fix_t;

typedef enum {
    SVY_NMEA_NONE = 0,         /* byte consumed, no complete sentence */
    SVY_NMEA_GGA,              /* valid GGA applied to fix */
    SVY_NMEA_RMC,              /* valid RMC applied to fix */
    SVY_NMEA_OTHER,            /* valid checksum, sentence type not used */
    SVY_NMEA_ERROR,            /* checksum/format error or line overflow */
} svy_nmea_event_t;

typedef struct {
    char line[SVY_NMEA_LINE_MAX + 2u];   /* "$" + body + NUL (minmea wants the '$') */
    size_t length;
    bool in_sentence;
    svy_nmea_fix_t fix;
    uint32_t sentence_count;   /* valid checksums */
    uint32_t error_count;      /* checksum/format/overflow, saturating */
} svy_nmea_parser_t;

void svy_nmea_init(svy_nmea_parser_t *parser);
svy_nmea_event_t svy_nmea_push_byte(svy_nmea_parser_t *parser, uint8_t byte);

#endif /* SVY_NMEA_H */

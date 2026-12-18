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
 * next '$'. Sentences without a valid "*hh" checksum are rejected.
 *
 * Sky view (diagnostics only, never recorded): GSV gives every satellite in
 * view (system, PRN, elevation, azimuth, C/N0), GSA the PRNs used in the fix
 * plus fix mode and DOPs. GSV comes in groups of up to 4 satellites per
 * sentence, one group per talker and signal (NMEA 4.10+ adds the signal ID
 * as the last field); message 1 of a group replaces that group's satellites.
 * A run of consecutive GSA sentences (one per constellation) replaces the
 * used set. */

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* NMEA caps a sentence at 82 characters; leave headroom for vendor ones. */
#define SVY_NMEA_LINE_MAX 100u

/* Any DOP (HDOP/PDOP/VDOP, x100) that is unknown or out of range. */
#define SVY_DOP_NONE 0xFFFFu

typedef struct {
    int32_t latitude_e7;       /* deg * 1e7, + = north */
    int32_t longitude_e7;      /* deg * 1e7, + = east */
    int32_t altitude_dm;       /* metres above MSL * 10 (GGA) */
    uint16_t speed_dkmh;       /* km/h * 10 (RMC) */
    uint16_t course_cdeg;      /* deg * 100, 0..35999 (RMC, empty = unchanged) */
    uint16_t hdop_centi;       /* HDOP * 100 (GGA), SVY_DOP_NONE = unknown */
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

/* GNSS system IDs, as in the NMEA 4.10 GSA system field. */
typedef enum {
    SVY_GNSS_UNKNOWN = 0,
    SVY_GNSS_GPS = 1,          /* PRN 33..64 under GP are SBAS */
    SVY_GNSS_GLONASS = 2,
    SVY_GNSS_GALILEO = 3,
    SVY_GNSS_BEIDOU = 4,
    SVY_GNSS_QZSS = 5,
    SVY_GNSS_NAVIC = 6,
} svy_gnss_t;

/* Enough for every L1 satellite a single-band receiver reports at once
 * (typically 20..40 with four constellations). Extra ones are dropped and
 * counted in sky_dropped. */
#define SVY_NMEA_SKY_MAX 64u
#define SVY_NMEA_USED_MAX 64u
#define SVY_SAT_NO_ELEVATION INT8_MIN
#define SVY_SAT_NO_AZIMUTH 0xFFFFu

typedef struct {
    uint16_t prn;
    uint16_t azimuth_deg;      /* 0..359, SVY_SAT_NO_AZIMUTH = empty field */
    int8_t elevation_deg;      /* -90..90, SVY_SAT_NO_ELEVATION = empty field */
    uint8_t cno_dbhz;          /* signal, dB-Hz; 0 = not tracked (empty field) */
    uint8_t system;            /* svy_gnss_t, from the talker */
    uint8_t signal_id;         /* NMEA 4.10 signal ID, 0 = not given */
} svy_nmea_sat_t;

typedef struct {
    uint8_t system;
    uint16_t prn;
} svy_nmea_used_t;

typedef struct {
    svy_nmea_sat_t sats[SVY_NMEA_SKY_MAX];
    uint8_t count;
    svy_nmea_used_t used[SVY_NMEA_USED_MAX];
    uint8_t used_count;
    uint8_t fix_mode;          /* GSA: 1 = no fix, 2 = 2D, 3 = 3D, 0 = unknown */
    uint16_t pdop_centi;       /* GSA, SVY_DOP_NONE = unknown */
    uint16_t vdop_centi;
    uint32_t dropped;          /* satellites that did not fit, saturating */
} svy_nmea_sky_t;

typedef enum {
    SVY_NMEA_NONE = 0,         /* byte consumed, no complete sentence */
    SVY_NMEA_GGA,              /* valid GGA applied to fix */
    SVY_NMEA_RMC,              /* valid RMC applied to fix */
    SVY_NMEA_GSV,              /* valid GSV applied to sky */
    SVY_NMEA_GSA,              /* valid GSA applied to sky */
    SVY_NMEA_OTHER,            /* valid checksum, sentence type not used */
    SVY_NMEA_ERROR,            /* checksum/format error or line overflow */
} svy_nmea_event_t;

typedef struct {
    char line[SVY_NMEA_LINE_MAX + 2u];   /* "$" + body + NUL (minmea wants the '$') */
    size_t length;
    bool in_sentence;
    svy_nmea_fix_t fix;
    svy_nmea_sky_t sky;
    bool last_was_gsa;         /* the previous valid sentence was a GSA */
    uint32_t sentence_count;   /* valid checksums */
    uint32_t error_count;      /* sum of the four below, saturating */
    /* Why lines were rejected (diagnostics), each saturating:
     *   err_binary   a non-printable byte inside a line: normally UBX binary
     *                (a 0x24 '$' inside a UBX frame starts a fake line)
     *   err_long     longer than SVY_NMEA_LINE_MAX
     *   err_checksum missing or wrong "*hh"
     *   err_format   checksum OK but GGA/RMC/GSV/GSA fields rejected */
    uint32_t err_binary;
    uint32_t err_long;
    uint32_t err_checksum;
    uint32_t err_format;
    /* Start of the last err_format sentence, e.g. "GPGSV,3,1,11,03,03,1"
     * (NUL-terminated), to see what the parser did not like. */
    char last_bad[24];
} svy_nmea_parser_t;

void svy_nmea_init(svy_nmea_parser_t *parser);
svy_nmea_event_t svy_nmea_push_byte(svy_nmea_parser_t *parser, uint8_t byte);

/* True if GSA listed (system, prn) as used in the current fix. */
bool svy_nmea_sat_used(const svy_nmea_sky_t *sky, uint8_t system, uint16_t prn);

#endif /* SVY_NMEA_H */

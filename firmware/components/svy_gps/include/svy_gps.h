#ifndef SVY_GPS_H
#define SVY_GPS_H

/* GPS state on top of the NMEA parser: status/staleness (from the UGV
 * ugv_gps.c), a ring of recent fixes, time interpolation of the position
 * for Wi-Fi sightings, and GPS UTC -> unix time.
 *
 * Pure C (no ESP-IDF), host-tested in Tests/esp32/test_gps.c. Not
 * thread-safe: svy_gps_uart.c owns the instance and locks around calls.
 *
 * Status, from the time of the last *valid* NMEA sentence:
 *   NOT_PRESENT  no valid sentence ever (module missing or miswired)
 *   NO_FIX       module talking, no fix
 *   FIX          module talking, valid fix
 *   STALE        no valid sentence for SVY_GPS_STALE_MS (unplugged, UART fault)
 * Failure behaviour: sightings outside FIX are recorded without POS_VALID;
 * the last position is kept for display only. */

#include "svy_nmea.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* The M100-5883 outputs at 10 Hz; 2 s without a valid sentence = stale. */
#define SVY_GPS_STALE_MS 2000u
/* 64 fixes = 6.4 s at 10 Hz: covers a scan channel dwell plus margin. */
#define SVY_GPS_RING_LEN 64u
/* Two fixes further apart than this are not interpolated (a fix gap). */
#define SVY_GPS_MAX_INTERP_GAP_MS 1000u
/* A time after the newest fix by at most this uses the newest fix as is. */
#define SVY_GPS_MAX_HOLD_MS 500u
/* GPS time anchor is trusted for this long without a new RMC. Crystal
 * drift (~20 ppm) adds < 75 ms per hour. */
#define SVY_GPS_TIME_HOLD_MS (3600u * 1000u)

/* svy_position_t.flags, same bit values as the record flags. */
#define SVY_POS_VALID  0x01u
#define SVY_POS_INTERP 0x02u

typedef enum {
    SVY_GPS_NOT_PRESENT = 0,
    SVY_GPS_NO_FIX = 1,
    SVY_GPS_FIX = 2,
    SVY_GPS_STALE = 3,
} svy_gps_status_t;

typedef struct {
    uint32_t t_ms;             /* uptime when the GGA of this epoch completed */
    int32_t lat_e7;
    int32_t lon_e7;
    int32_t alt_dm;
    uint16_t hdop_centi;
    uint16_t speed_dkmh;
    uint16_t course_cdeg;
    uint8_t sats;
} svy_fix_t;

typedef struct {
    int32_t lat_e7;
    int32_t lon_e7;
    int32_t alt_dm;
    uint16_t hdop_centi;
    uint16_t speed_dkmh;
    uint16_t course_cdeg;
    uint8_t sats;
    uint8_t flags;             /* SVY_POS_VALID | SVY_POS_INTERP */
} svy_position_t;

typedef struct {
    svy_nmea_parser_t parser;
    bool ever_valid;
    uint32_t last_valid_ms;
    /* Ring of fixes, oldest overwritten. ring_count = total ever pushed. */
    svy_fix_t ring[SVY_GPS_RING_LEN];
    uint32_t ring_count;
    /* A no-fix GGA after the newest ring entry ends the hold window. */
    bool lost_after_newest;
    uint32_t lost_ms;
    /* Time anchor: unix time at uptime anchor_ms (from an active RMC). */
    bool time_valid;
    uint32_t anchor_ms;
    /* Uptime of the last GSV/GSA (sky view), for its age. */
    bool sky_seen;
    uint32_t sky_ms;
    uint32_t anchor_unix_s;
    uint16_t anchor_unix_ms;
} svy_gps_t;

void svy_gps_init(svy_gps_t *gps);

/* Feeds raw UART bytes received at now_ms. */
void svy_gps_feed(svy_gps_t *gps, const uint8_t *data, size_t length, uint32_t now_ms);

svy_gps_status_t svy_gps_status(const svy_gps_t *gps, uint32_t now_ms);
/* "not_present" | "no_fix" | "fix" | "stale" (docs/api.md); unknown -> "not_present". */
const char *svy_gps_status_name(svy_gps_status_t s);

/* Position at uptime t_ms: interpolated between the two surrounding fixes,
 * or the newest fix if t_ms is at most SVY_GPS_MAX_HOLD_MS after it and the
 * fix was not lost in between. Returns false (out zeroed) otherwise. */
bool svy_gps_position_at(const svy_gps_t *gps, uint32_t t_ms, svy_position_t *out);

/* UTC unix time at uptime t_ms from the time anchor. False if no anchor
 * or the anchor is older than SVY_GPS_TIME_HOLD_MS. */
bool svy_gps_unix_at(const svy_gps_t *gps, uint32_t t_ms, uint32_t *unix_s, uint16_t *ms);

/* Days since 1970-01-01 for a proleptic Gregorian date (H. Hinnant). */
int32_t svy_days_from_civil(int32_t y, uint32_t m, uint32_t d);
/* Inverse of svy_days_from_civil: date of day `days` since 1970-01-01. */
void svy_civil_from_days(int32_t days, int32_t *y, uint32_t *m, uint32_t *d);

/* NMEA ddmmyy + hhmmss -> unix seconds. Two-digit years are 2000..2099. */
uint32_t svy_nmea_to_unix(uint32_t ddmmyy, uint32_t hhmmss);

#endif /* SVY_GPS_H */

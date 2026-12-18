#ifndef SVY_GPS_UART_H
#define SVY_GPS_UART_H

/* GPS on hardware UART1 (GPIO16 RX / GPIO15 TX, 115200 baud) and the
 * thread-safe accessors every other task uses. Owns the single svy_gps_t.
 * The gps task (core 1) also sets the module's output (svy_ubx.h) when it
 * starts talking and whenever UBX binary reappears, at most 5 times per
 * connection, 10 s apart.
 *
 * Failure behaviour: if the driver cannot be installed, svy_gps_uart_start
 * returns the error and the getters report NOT_PRESENT; scanning goes on
 * without positions. A FIFO or ring overflow is counted and the ring is
 * still read (only the bytes that did not fit are lost); the NMEA parser
 * drops the cut line by checksum and resynchronises on the next '$'. A
 * module that ignores the config keeps its factory output. */

#include "svy_gps.h"

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    svy_gps_status_t status;
    bool has_position;         /* a fix was seen since boot (last one shown) */
    bool time_valid;
    int32_t lat_e7;
    int32_t lon_e7;
    int32_t alt_dm;
    uint16_t hdop_centi;
    uint16_t speed_dkmh;
    uint16_t course_cdeg;
    uint8_t sats;
    uint32_t unix_s;           /* now, if time_valid */
    uint16_t unix_ms;
    uint32_t sentences;
    uint32_t errors;
    uint32_t err_binary;       /* see svy_nmea_parser_t */
    uint32_t err_long;
    uint32_t err_checksum;
    uint32_t err_format;
    char last_bad[24];
    uint32_t uart_overflows;
} svy_gps_snapshot_t;

/* Satellites in view (GSV) and the fix's DOPs (GSA), for diagnostics. */
typedef struct {
    bool seen;                 /* any GSV/GSA since boot */
    uint32_t age_ms;           /* since the last GSV/GSA, if seen */
    uint8_t fix_mode;          /* 0 unknown, 1 no fix, 2 = 2D, 3 = 3D */
    uint16_t pdop_centi;       /* SVY_DOP_NONE = unknown */
    uint16_t hdop_centi;
    uint16_t vdop_centi;
    uint8_t count;
    uint32_t dropped;
    svy_nmea_sat_t sats[SVY_NMEA_SKY_MAX];
    uint64_t used_mask;        /* bit i: sats[i] is used in the fix */
} svy_gps_sky_t;

esp_err_t svy_gps_uart_start(void);

/* Copies the sky view (about 600 B: keep `out` static, not on a task stack). */
void svy_gps_get_sky(uint32_t now_ms, svy_gps_sky_t *out);

void svy_gps_get_snapshot(uint32_t now_ms, svy_gps_snapshot_t *out);
bool svy_gps_get_position_at(uint32_t t_ms, svy_position_t *out);
bool svy_gps_get_unix_at(uint32_t t_ms, uint32_t *unix_s, uint16_t *ms);

#endif /* SVY_GPS_UART_H */

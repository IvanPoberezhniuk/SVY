#ifndef SVY_GPS_UART_H
#define SVY_GPS_UART_H

/* GPS on hardware UART1 (GPIO16 RX / GPIO15 TX, 115200 baud) and the
 * thread-safe accessors every other task uses. Owns the single svy_gps_t.
 *
 * Failure behaviour: if the driver cannot be installed, svy_gps_uart_start
 * returns the error and the getters report NOT_PRESENT; scanning goes on
 * without positions. A FIFO overflow flushes the UART and is counted; the
 * NMEA parser resynchronises on the next '$'. */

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
    uint32_t uart_overflows;
} svy_gps_snapshot_t;

esp_err_t svy_gps_uart_start(void);

void svy_gps_get_snapshot(uint32_t now_ms, svy_gps_snapshot_t *out);
bool svy_gps_get_position_at(uint32_t t_ms, svy_position_t *out);
bool svy_gps_get_unix_at(uint32_t t_ms, uint32_t *unix_s, uint16_t *ms);

#endif /* SVY_GPS_UART_H */

#ifndef SVY_SCAN_UTIL_H
#define SVY_SCAN_UTIL_H

/* Pure helpers of the scanner (no ESP-IDF headers; host-tested in
 * Tests/esp32/test_scan_util.c). */

#include "svy_gps.h"
#include "svy_record.h"

#include <stdbool.h>
#include <stdint.h>

/* Next channel after `current` whose bit is set in mask (bit n = channel n,
 * 1..13), wrapping 13 -> 1. Returns 1 for an empty mask. */
uint8_t svy_scan_next_channel(uint8_t current, uint16_t mask);
/* Lowest channel in mask (where a sweep starts). */
uint8_t svy_scan_first_channel(uint16_t mask);

/* Stamps an OBS record with the GPS position and time of its mid-dwell
 * instant. Without a position the fields stay zero and hdop is 0xFFFF:
 * POS_VALID is the only thing a reader may trust. */
void svy_scan_apply_fix(svy_record_t *rec, const svy_position_t *pos, bool pos_ok, bool time_ok,
                        uint32_t unix_s, uint16_t unix_ms);

#endif /* SVY_SCAN_UTIL_H */

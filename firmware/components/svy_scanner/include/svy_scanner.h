#ifndef SVY_SCANNER_H
#define SVY_SCANNER_H

/* Per-channel Wi-Fi scan loop (docs/architecture.md "Scan timing").
 *
 * One esp_wifi_scan_start per channel, so every result gets the channel's
 * mid-dwell time and a GPS position interpolated at that time instead of a
 * whole-sweep stamp. Passive by default: the payload transmits nothing to
 * scan. Results are mapped to OBS records (IDF enums -> svy_auth_t etc.) and
 * handed to the sink in the scanner task.
 *
 * Failure behaviour: a failed scan start or a SCAN_DONE timeout is counted,
 * the loop waits 500 ms and moves to the next channel. More than
 * SVY_SCANNER_MAX_APS results on one channel keep the strongest (IDF sorts
 * by RSSI) and count the rest as overflow. */

#include "svy_record.h"

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_SCANNER_MAX_APS 64u

typedef void (*svy_scanner_sink_t)(const svy_record_t *obs);

typedef struct {
    bool running;
    bool active;
    uint8_t channel;           /* channel being / last scanned */
    uint32_t sweeps;
    uint32_t sightings;
    uint32_t errors;
    uint32_t overflow;
    uint32_t last_sweep_ms;    /* duration of the last full sweep */
} svy_scanner_stats_t;

esp_err_t svy_scanner_start(svy_scanner_sink_t sink);
void svy_scanner_set_running(bool run);
void svy_scanner_set_params(bool active, uint16_t dwell_ms, uint16_t channel_mask);
void svy_scanner_get_stats(svy_scanner_stats_t *out);

#endif /* SVY_SCANNER_H */

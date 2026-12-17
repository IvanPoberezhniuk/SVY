#ifndef SVY_SURVEY_H
#define SVY_SURVEY_H

/* Live AP table of the current session: one entry per BSSID with first/
 * last seen, sighting count, strongest RSSI and where it was heard, and an
 * RSSI-weighted centroid as a position estimate.
 *
 * Pure C, host-tested in Tests/esp32/test_survey.c. Not thread-safe:
 * svy_app locks around every call and while reading returned pointers.
 *
 * Storage is caller-provided (allocated once in PSRAM at boot), an
 * open-addressing hash table with linear probing. Entries also form a
 * doubly linked list in change order (seq), so "changed since seq N"
 * queries for the web UI cost O(changes), not O(table).
 *
 * Failure behaviour: when max_entries is reached, new BSSIDs are counted in
 * `dropped` and not added; existing entries keep updating. The sealed log
 * is independent of this table and still receives every sighting. */

#include "svy_record.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_SURVEY_NONE 0xFFFFu
#define SVY_SURVEY_MAX_SLOTS 32768u   /* uint16_t list links */

typedef struct {
    double w_sum;              /* centroid accumulators, POS_VALID sightings only */
    double w_lat;
    double w_lon;
    uint32_t count;
    uint32_t first_unix;
    uint32_t last_unix;
    uint32_t seq;              /* survey seq of the last change */
    int32_t best_lat_e7;       /* position at the strongest sighting with a fix */
    int32_t best_lon_e7;
    uint16_t prev;             /* change-order list */
    uint16_t next;
    uint8_t bssid[6];
    uint8_t used;
    uint8_t ssid_len;
    uint8_t ssid[SVY_SSID_MAX];
    uint8_t channel;
    uint8_t auth;
    uint8_t cipher;
    uint8_t phy;
    int8_t rssi_max;
    int8_t best_rssi;          /* RSSI of the best_* sighting */
    uint8_t flags;             /* SVY_AP_F_* */
} svy_ap_t;

#define SVY_AP_F_HIDDEN   0x01u
#define SVY_AP_F_HAS_BEST 0x02u   /* best_* holds a POS_VALID position */

typedef enum {
    SVY_SURVEY_ADDED = 0,
    SVY_SURVEY_UPDATED = 1,
    SVY_SURVEY_FULL = 2,
    SVY_SURVEY_IGNORED = 3,    /* not an OBS record */
} svy_survey_result_t;

typedef struct {
    svy_ap_t *slots;
    uint32_t slot_count;       /* power of two */
    uint32_t max_entries;      /* 3/4 of slot_count */
    uint32_t entries;
    uint32_t seq;              /* increments on every change */
    uint32_t dropped;
    uint16_t oldest;           /* list head (smallest seq) */
    uint16_t newest;           /* list tail */
} svy_survey_t;

/* slot_count must be a power of two, 4..SVY_SURVEY_MAX_SLOTS. Returns false
 * otherwise. */
bool svy_survey_init(svy_survey_t *s, svy_ap_t *storage, uint32_t slot_count);
void svy_survey_clear(svy_survey_t *s);

svy_survey_result_t svy_survey_add(svy_survey_t *s, const svy_record_t *obs);
const svy_ap_t *svy_survey_find(const svy_survey_t *s, const uint8_t bssid[6]);

/* Fills out[] with up to `limit` entries whose seq > since, in ascending
 * seq order. *more is set when further entries remain after the last one.
 * Pointers are valid until the next add/clear. */
uint32_t svy_survey_changed_since(const svy_survey_t *s, uint32_t since,
                                  const svy_ap_t **out, uint32_t limit, bool *more);

/* RSSI-weighted centroid. False when no sighting had a position. */
bool svy_ap_estimate(const svy_ap_t *ap, int32_t *lat_e7, int32_t *lon_e7);

/* Weight 10^((rssi+100)/20), rssi clamped to -100..0 dBm: 1 at -100 dBm,
 * 10 per 20 dB, so the few strongest sightings dominate the centroid. */
double svy_rssi_weight(int8_t rssi);

#endif /* SVY_SURVEY_H */

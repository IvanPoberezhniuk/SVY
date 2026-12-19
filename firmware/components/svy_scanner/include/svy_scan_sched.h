#ifndef SVY_SCAN_SCHED_H
#define SVY_SCAN_SCHED_H

/* Which channel to scan next (pure; host-tested in
 * Tests/esp32/test_scan_sched.c).
 *
 * Even: channels in order, each once per sweep.
 * Adaptive: channels where APs were heard lately are visited more often. The
 * next channel is the one with the highest (visits since it was last
 * scanned) x weight, weight 1 (quiet) .. 3 (busy), so the time between two
 * visits falls as the weight rises, and a quiet channel still comes round:
 * its age grows until it wins. With 13 channels the longest wait is 37
 * visits (12 busy channels x 3 + 1), about 4.4 s at a 120 ms dwell.
 *
 * A sweep ends when every enabled channel was visited since the last sweep
 * ended; in adaptive mode busy channels were visited several times in it.
 *
 * Failure behaviour: a failed scan counts as a visit (the next channel gets
 * its turn) but does not change what is known about the channel. Not
 * thread-safe: owned by the scanner task. */

#include "svy_record.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_SCHED_WEIGHT_MAX 3u

typedef struct {
    uint16_t mask;                              /* enabled channels, bit n = channel n */
    uint16_t unseen;                            /* not visited yet in this sweep */
    uint8_t current;                            /* last visited, 0 = none */
    uint32_t visits;                            /* counts every visit; wraps */
    uint32_t last_visit[SVY_CHANNEL_MAX + 1u];  /* value of visits at the last visit */
    uint16_t heard_x16[SVY_CHANNEL_MAX + 1u];   /* APs per visit x 16: jumps up, decays */
} svy_scan_sched_t;

/* Starts a sweep over mask and forgets what was heard. */
void svy_scan_sched_init(svy_scan_sched_t *s, uint16_t mask);
/* Starts a new sweep (scan stopped and started) but keeps what was heard. */
void svy_scan_sched_restart(svy_scan_sched_t *s);
/* True before the first visit of a sweep. */
bool svy_scan_sched_sweep_start(const svy_scan_sched_t *s);
/* The channel to scan now. Follow it with svy_scan_sched_visited(). */
uint8_t svy_scan_sched_next(const svy_scan_sched_t *s, bool adaptive);
/* Records the visit: `heard` APs whose own channel is `channel` (ignored if
 * !ok). Returns true when it completed a sweep. */
bool svy_scan_sched_visited(svy_scan_sched_t *s, uint8_t channel, bool ok, uint16_t heard);
/* 1 = quiet .. SVY_SCHED_WEIGHT_MAX = busy. */
uint32_t svy_scan_sched_weight(const svy_scan_sched_t *s, uint8_t channel);

#endif /* SVY_SCAN_SCHED_H */

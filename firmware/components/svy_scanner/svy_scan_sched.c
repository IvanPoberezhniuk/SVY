#include "svy_scan_sched.h"

#include "svy_scan_util.h"

#include <string.h>

/* Weight steps, APs per visit x 16. */
#define HEARD_SOME_X16 8u        /* 0.5 AP: heard on most recent visits */
#define HEARD_BUSY_X16 48u       /* 3 APs */
/* Keeps x16 in range; far above any useful count. */
#define HEARD_MAX 1000u

void svy_scan_sched_init(svy_scan_sched_t *s, uint16_t mask)
{
    memset(s, 0, sizeof(*s));
    s->mask = mask;
    svy_scan_sched_restart(s);
}

void svy_scan_sched_restart(svy_scan_sched_t *s)
{
    s->unseen = s->mask;
    s->current = 0u;
    /* Equal ages: the first sweep goes through the channels in order. */
    for (uint8_t ch = 0u; ch <= SVY_CHANNEL_MAX; ++ch) {
        s->last_visit[ch] = s->visits;
    }
}

bool svy_scan_sched_sweep_start(const svy_scan_sched_t *s)
{
    return s->unseen == s->mask;
}

uint32_t svy_scan_sched_weight(const svy_scan_sched_t *s, uint8_t channel)
{
    const uint16_t h = s->heard_x16[channel];
    return h >= HEARD_BUSY_X16 ? SVY_SCHED_WEIGHT_MAX : h >= HEARD_SOME_X16 ? 2u : 1u;
}

uint8_t svy_scan_sched_next(const svy_scan_sched_t *s, bool adaptive)
{
    const uint8_t first = svy_scan_next_channel(s->current, s->mask);
    if (!adaptive) {
        return first;
    }
    /* Ties go to the first one after the current channel. */
    uint8_t best = first;
    uint32_t best_score = 0u;
    uint8_t ch = first;
    do {
        const uint32_t age = s->visits - s->last_visit[ch];   /* wrap-safe */
        const uint32_t score = (age + 1u) * svy_scan_sched_weight(s, ch);
        /* Never the same channel twice in a row unless it is the only one. */
        if (ch != s->current && score > best_score) {
            best = ch;
            best_score = score;
        }
        ch = svy_scan_next_channel(ch, s->mask);
    } while (ch != first);
    return best;
}

bool svy_scan_sched_visited(svy_scan_sched_t *s, uint8_t channel, bool ok, uint16_t heard)
{
    if (channel == 0u || channel > SVY_CHANNEL_MAX) {
        return false;
    }
    s->visits++;
    s->last_visit[channel] = s->visits;
    s->current = channel;
    if (ok) {
        const uint16_t now = (uint16_t)((heard > HEARD_MAX ? HEARD_MAX : heard) * 16u);
        uint16_t *h = &s->heard_x16[channel];
        /* Up at once: the drone has just reached these APs. Down by a
         * quarter per visit: one missed beacon does not make it quiet. */
        if (now >= *h) {
            *h = now;
        } else {
            *h = (uint16_t)(*h - (uint16_t)((*h - now + 3u) / 4u));
        }
    }
    s->unseen &= (uint16_t)~(1u << channel);
    if (s->unseen == 0u) {
        s->unseen = s->mask;
        return true;
    }
    return false;
}

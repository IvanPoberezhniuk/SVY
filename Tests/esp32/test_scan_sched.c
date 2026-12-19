/* Host tests for svy_scan_sched.c (even and adaptive channel order). */
#include "svy_scan_sched.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

#define ALL 0x3FFEu
#define CH(n) (1u << (n))

typedef struct {
    uint32_t count[14];
    uint32_t max_gap[14];
    uint32_t sweeps;
} run_t;

/* `n` visits with `aps[ch]` APs heard on each visit of channel ch. */
static run_t run(svy_scan_sched_t *s, bool adaptive, const uint16_t aps[14], uint32_t n)
{
    run_t r;
    memset(&r, 0, sizeof(r));
    uint32_t last[14] = {0};
    for (uint32_t i = 1u; i <= n; ++i) {
        const uint8_t ch = svy_scan_sched_next(s, adaptive);
        assert((s->mask & CH(ch)) != 0u);
        const uint32_t gap = i - last[ch];
        if (gap > r.max_gap[ch]) r.max_gap[ch] = gap;
        last[ch] = i;
        r.count[ch]++;
        if (svy_scan_sched_visited(s, ch, true, aps[ch])) r.sweeps++;
    }
    return r;
}

static void test_even(void)
{
    svy_scan_sched_t s;
    svy_scan_sched_init(&s, ALL);
    for (uint32_t i = 0u; i < 39u; ++i) {
        assert(svy_scan_sched_sweep_start(&s) == (i % 13u == 0u));
        const uint8_t ch = svy_scan_sched_next(&s, false);
        assert(ch == i % 13u + 1u);
        assert(svy_scan_sched_visited(&s, ch, true, 5u) == (ch == 13u));
    }
}

static void test_adaptive_quiet_is_even(void)
{
    svy_scan_sched_t s;
    const uint16_t none[14] = {0};
    svy_scan_sched_init(&s, ALL);
    const run_t r = run(&s, true, none, 130u);
    for (uint8_t ch = 1u; ch <= 13u; ++ch) {
        assert(r.count[ch] == 10u && r.max_gap[ch] == 13u);
    }
    assert(r.sweeps == 10u);
}

static void test_adaptive_prefers_busy(void)
{
    svy_scan_sched_t s;
    uint16_t aps[14] = {0};
    aps[1] = 5u; aps[6] = 8u; aps[11] = 4u;
    svy_scan_sched_init(&s, ALL);
    (void)run(&s, true, aps, 26u);
    const run_t r = run(&s, true, aps, 1300u);
    /* Even order would give 100 visits each. */
    for (uint8_t ch = 1u; ch <= 13u; ++ch) {
        if (aps[ch] != 0u) assert(r.count[ch] >= 170u);
        else assert(r.count[ch] >= 60u && r.max_gap[ch] <= 22u);
    }
}

static void test_no_starvation(void)
{
    /* The worst case for channel 7: everything else is busy. */
    svy_scan_sched_t s;
    uint16_t aps[14];
    for (uint8_t i = 0u; i < 14u; ++i) aps[i] = i == 7u ? 0u : 20u;
    svy_scan_sched_init(&s, ALL);
    const run_t r = run(&s, true, aps, 5000u);
    assert(r.count[7] > 0u && r.max_gap[7] <= 37u);
}

static void test_learns_and_forgets(void)
{
    svy_scan_sched_t s;
    svy_scan_sched_init(&s, ALL);
    assert(svy_scan_sched_weight(&s, 6u) == 1u);
    (void)svy_scan_sched_visited(&s, 6u, true, 10u);
    assert(svy_scan_sched_weight(&s, 6u) == 3u);      /* at once */
    (void)svy_scan_sched_visited(&s, 6u, true, 0u);
    assert(svy_scan_sched_weight(&s, 6u) == 3u);      /* one miss */
    (void)svy_scan_sched_visited(&s, 6u, false, 0u);  /* failed scan: no news */
    assert(s.heard_x16[6] == 120u);
    for (int i = 0; i < 30; ++i) (void)svy_scan_sched_visited(&s, 6u, true, 0u);
    assert(svy_scan_sched_weight(&s, 6u) == 1u && s.heard_x16[6] == 0u);
    (void)svy_scan_sched_visited(&s, 6u, true, 0xFFFFu);  /* clamped, no overflow */
    assert(svy_scan_sched_weight(&s, 6u) == 3u);
}

static void test_edges(void)
{
    svy_scan_sched_t s;
    const uint16_t none[14] = {0};
    svy_scan_sched_init(&s, (uint16_t)CH(13));        /* one channel */
    const run_t r = run(&s, true, none, 5u);
    assert(r.count[13] == 5u && r.sweeps == 5u);

    svy_scan_sched_init(&s, ALL);                     /* failed visits still end a sweep */
    uint32_t sweeps = 0u;
    for (uint32_t i = 0u; i < 26u; ++i) {
        sweeps += svy_scan_sched_visited(&s, svy_scan_sched_next(&s, true), false, 0u) ? 1u : 0u;
    }
    assert(sweeps == 2u);

    svy_scan_sched_init(&s, ALL);                     /* the visit counter wraps */
    s.visits = 0xFFFFFFF0u;
    svy_scan_sched_restart(&s);
    const run_t w = run(&s, true, none, 130u);
    assert(w.sweeps == 10u && w.max_gap[13] == 13u);

    (void)svy_scan_sched_visited(&s, 3u, true, 9u);   /* a restart keeps what was heard */
    svy_scan_sched_restart(&s);
    assert(svy_scan_sched_sweep_start(&s) && svy_scan_sched_weight(&s, 3u) == 3u);
    assert(!svy_scan_sched_visited(&s, 0u, true, 1u) && !svy_scan_sched_visited(&s, 14u, true, 1u));
}

int main(void)
{
    test_even();
    test_adaptive_quiet_is_even();
    test_adaptive_prefers_busy();
    test_no_starvation();
    test_learns_and_forgets();
    test_edges();
    puts("test_scan_sched: OK");
    return 0;
}

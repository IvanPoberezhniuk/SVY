/* Host tests for svy_survey.c: insert/update, hidden SSIDs, best position,
 * centroid, change-order deltas, full table. */
#include "svy_survey.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static svy_ap_t s_storage[64];

static svy_record_t obs(uint8_t last_byte, int8_t rssi, int32_t lat_e7, bool pos, const char *ssid)
{
    svy_record_t r;
    memset(&r, 0, sizeof(r));
    r.type = SVY_REC_OBS;
    r.bssid[0] = 0x10;
    r.bssid[5] = last_byte;
    r.rssi = rssi;
    r.channel = 6u;
    r.auth = SVY_AUTH_WPA2_PSK;
    r.lat_e7 = lat_e7;
    r.lon_e7 = 300000000;
    r.unix_s = 1797408000u;
    r.flags = (uint8_t)((pos ? SVY_REC_F_POS_VALID : 0u) | SVY_REC_F_TIME_VALID);
    r.ssid_len = (uint8_t)strlen(ssid);
    memcpy(r.ssid, ssid, r.ssid_len);
    if (r.ssid_len == 0u) r.flags |= SVY_REC_F_HIDDEN_SSID;
    return r;
}

static void test_init_rejects_bad_sizes(void)
{
    svy_survey_t s;
    assert(!svy_survey_init(&s, s_storage, 48u));      /* not a power of two */
    assert(!svy_survey_init(&s, s_storage, 2u));
    assert(svy_survey_init(&s, s_storage, 64u));
    assert(s.max_entries == 48u);
}

static void test_add_update_best_and_centroid(void)
{
    svy_survey_t s;
    assert(svy_survey_init(&s, s_storage, 64u));
    svy_record_t r = obs(1, -80, 500000000, true, "Net");
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_ADDED);
    r = obs(1, -60, 500001000, true, "Net");
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_UPDATED);
    r = obs(1, -50, 0, false, "Net");                   /* strongest, but no fix */
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_UPDATED);

    const uint8_t bssid[6] = {0x10, 0, 0, 0, 0, 1};
    const svy_ap_t *ap = svy_survey_find(&s, bssid);
    assert(ap != NULL && ap->count == 3u && ap->rssi_max == -50);
    assert((ap->flags & SVY_AP_F_HAS_BEST) != 0u && ap->best_rssi == -60);
    assert(ap->best_lat_e7 == 500001000);                /* strongest *with* a fix */

    /* Weights: -80 dBm -> 10, -60 dBm -> 100; centroid 10/110 of the way. */
    int32_t lat, lon;
    assert(svy_ap_estimate(ap, &lat, &lon));
    assert(lat == 500000000 + 909 && lon == 300000000);
    assert(svy_rssi_weight(-100) == 1.0 && svy_rssi_weight(-120) == 1.0);

    /* Not an OBS record. */
    r.type = SVY_REC_TRACK;
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_IGNORED);
}

static void test_hidden_ssid_resolves(void)
{
    svy_survey_t s;
    assert(svy_survey_init(&s, s_storage, 64u));
    svy_record_t r = obs(2, -70, 0, false, "");
    svy_survey_add(&s, &r);
    const uint8_t bssid[6] = {0x10, 0, 0, 0, 0, 2};
    const svy_ap_t *ap = svy_survey_find(&s, bssid);
    assert((ap->flags & SVY_AP_F_HIDDEN) != 0u && ap->ssid_len == 0u);
    assert(!svy_ap_estimate(ap, &(int32_t){0}, &(int32_t){0}));
    r = obs(2, -70, 0, false, "Revealed");
    svy_survey_add(&s, &r);
    assert((ap->flags & SVY_AP_F_HIDDEN) == 0u && ap->ssid_len == 8u);
    r = obs(2, -70, 0, false, "");                       /* hidden again: keep the name */
    svy_survey_add(&s, &r);
    assert(ap->ssid_len == 8u && memcmp(ap->ssid, "Revealed", 8u) == 0);
}

static void test_changed_since(void)
{
    svy_survey_t s;
    assert(svy_survey_init(&s, s_storage, 64u));
    for (uint8_t i = 1; i <= 5; ++i) {
        svy_record_t r = obs(i, -70, 0, false, "x");
        svy_survey_add(&s, &r);
    }
    const uint32_t after_five = s.seq;
    svy_record_t r = obs(2, -65, 0, false, "x");         /* AP 2 changes again */
    svy_survey_add(&s, &r);

    const svy_ap_t *out[8];
    bool more;
    uint32_t n = svy_survey_changed_since(&s, 0u, out, 8u, &more);
    assert(n == 5u && !more);
    assert(out[0]->bssid[5] == 1u && out[4]->bssid[5] == 2u);   /* 2 moved to the end */
    for (uint32_t i = 1; i < n; ++i) assert(out[i]->seq > out[i - 1]->seq);

    n = svy_survey_changed_since(&s, after_five, out, 8u, &more);
    assert(n == 1u && out[0]->bssid[5] == 2u);
    n = svy_survey_changed_since(&s, s.seq, out, 8u, &more);
    assert(n == 0u && !more);

    n = svy_survey_changed_since(&s, 0u, out, 2u, &more);       /* paging */
    assert(n == 2u && more);
    n = svy_survey_changed_since(&s, out[1]->seq, out, 8u, &more);
    assert(n == 3u && !more);

    const uint32_t seq_before = s.seq;
    svy_survey_clear(&s);
    assert(s.entries == 0u && s.seq > seq_before);
    n = svy_survey_changed_since(&s, 0u, out, 8u, &more);
    assert(n == 0u);
}

static void test_full_table(void)
{
    svy_survey_t s;
    assert(svy_survey_init(&s, s_storage, 64u));
    for (uint32_t i = 0; i < s.max_entries; ++i) {
        svy_record_t r = obs((uint8_t)i, -70, 0, false, "f");
        r.bssid[4] = (uint8_t)(i >> 8);
        assert(svy_survey_add(&s, &r) == SVY_SURVEY_ADDED);
    }
    svy_record_t r = obs(200, -70, 0, false, "f");
    r.bssid[4] = 0x55;
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_FULL && s.dropped == 1u);
    r = obs(3, -40, 0, false, "f");                       /* existing still updates */
    assert(svy_survey_add(&s, &r) == SVY_SURVEY_UPDATED);
    assert(s.entries == s.max_entries);
}

int main(void)
{
    test_init_rejects_bad_sizes();
    test_add_update_best_and_centroid();
    test_hidden_ssid_resolves();
    test_changed_since();
    test_full_table();
    puts("all survey tests passed");
    return 0;
}

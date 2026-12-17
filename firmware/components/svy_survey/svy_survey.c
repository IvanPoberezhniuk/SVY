#include "svy_survey.h"

#include <math.h>
#include <string.h>

static uint32_t hash_bssid(const uint8_t bssid[6])
{
    /* FNV-1a; the low MAC bytes vary most, all six are mixed in. */
    uint32_t h = 2166136261u;
    for (int i = 0; i < 6; ++i) {
        h ^= bssid[i];
        h *= 16777619u;
    }
    return h;
}

bool svy_survey_init(svy_survey_t *s, svy_ap_t *storage, uint32_t slot_count)
{
    if (s == NULL || storage == NULL || slot_count < 4u || slot_count > SVY_SURVEY_MAX_SLOTS ||
        (slot_count & (slot_count - 1u)) != 0u) {
        return false;
    }
    s->slots = storage;
    s->slot_count = slot_count;
    s->max_entries = slot_count / 4u * 3u;
    svy_survey_clear(s);
    return true;
}

void svy_survey_clear(svy_survey_t *s)
{
    memset(s->slots, 0, (size_t)s->slot_count * sizeof(svy_ap_t));
    s->entries = 0u;
    s->dropped = 0u;
    s->oldest = SVY_SURVEY_NONE;
    s->newest = SVY_SURVEY_NONE;
    /* seq keeps counting so a client's "since" never matches stale data. */
    s->seq++;
}

/* Returns the slot holding bssid, or the empty slot where it would go. */
static uint32_t probe(const svy_survey_t *s, const uint8_t bssid[6])
{
    const uint32_t mask = s->slot_count - 1u;
    uint32_t i = hash_bssid(bssid) & mask;
    /* Terminates: the table is never more than 3/4 full. */
    while (s->slots[i].used && memcmp(s->slots[i].bssid, bssid, 6u) != 0) {
        i = (i + 1u) & mask;
    }
    return i;
}

static void list_unlink(svy_survey_t *s, uint16_t i)
{
    svy_ap_t *ap = &s->slots[i];
    if (ap->prev != SVY_SURVEY_NONE) {
        s->slots[ap->prev].next = ap->next;
    } else {
        s->oldest = ap->next;
    }
    if (ap->next != SVY_SURVEY_NONE) {
        s->slots[ap->next].prev = ap->prev;
    } else {
        s->newest = ap->prev;
    }
}

static void list_append(svy_survey_t *s, uint16_t i)
{
    svy_ap_t *ap = &s->slots[i];
    ap->prev = s->newest;
    ap->next = SVY_SURVEY_NONE;
    if (s->newest != SVY_SURVEY_NONE) {
        s->slots[s->newest].next = i;
    } else {
        s->oldest = i;
    }
    s->newest = i;
}

double svy_rssi_weight(int8_t rssi)
{
    int r = rssi;
    if (r < -100) r = -100;
    if (r > 0) r = 0;
    return pow(10.0, (double)(r + 100) / 20.0);
}

svy_survey_result_t svy_survey_add(svy_survey_t *s, const svy_record_t *obs)
{
    if (obs->type != SVY_REC_OBS) {
        return SVY_SURVEY_IGNORED;
    }
    const uint32_t i = probe(s, obs->bssid);
    svy_ap_t *ap = &s->slots[i];
    svy_survey_result_t result = SVY_SURVEY_UPDATED;
    if (!ap->used) {
        if (s->entries >= s->max_entries) {
            s->dropped++;
            return SVY_SURVEY_FULL;
        }
        memset(ap, 0, sizeof(*ap));
        ap->used = 1u;
        memcpy(ap->bssid, obs->bssid, 6u);
        ap->rssi_max = obs->rssi;
        ap->first_unix = obs->unix_s;
        s->entries++;
        result = SVY_SURVEY_ADDED;
    } else {
        list_unlink(s, (uint16_t)i);
    }

    /* A hidden network may later answer with its SSID: keep a non-empty
     * SSID once seen. */
    const bool hidden = (obs->flags & SVY_REC_F_HIDDEN_SSID) != 0u || obs->ssid_len == 0u;
    if (!hidden) {
        ap->ssid_len = obs->ssid_len > SVY_SSID_MAX ? (uint8_t)SVY_SSID_MAX : obs->ssid_len;
        memcpy(ap->ssid, obs->ssid, ap->ssid_len);
        ap->flags &= (uint8_t)~SVY_AP_F_HIDDEN;
    } else if (ap->ssid_len == 0u) {
        ap->flags |= SVY_AP_F_HIDDEN;
    }
    ap->channel = obs->channel;
    ap->auth = obs->auth;
    ap->cipher = obs->cipher;
    ap->phy = obs->phy;
    ap->count++;
    if (obs->unix_s != 0u) {
        if (ap->first_unix == 0u) {
            ap->first_unix = obs->unix_s;
        }
        ap->last_unix = obs->unix_s;
    }

    if (obs->rssi > ap->rssi_max) {
        ap->rssi_max = obs->rssi;
    }
    if ((obs->flags & SVY_REC_F_POS_VALID) != 0u) {
        const double w = svy_rssi_weight(obs->rssi);
        ap->w_sum += w;
        ap->w_lat += w * (double)obs->lat_e7;
        ap->w_lon += w * (double)obs->lon_e7;
        /* best = strongest sighting that had a position. */
        if ((ap->flags & SVY_AP_F_HAS_BEST) == 0u || obs->rssi > ap->best_rssi) {
            ap->best_rssi = obs->rssi;
            ap->best_lat_e7 = obs->lat_e7;
            ap->best_lon_e7 = obs->lon_e7;
            ap->flags |= SVY_AP_F_HAS_BEST;
        }
    }

    ap->seq = ++s->seq;
    list_append(s, (uint16_t)i);
    return result;
}

const svy_ap_t *svy_survey_find(const svy_survey_t *s, const uint8_t bssid[6])
{
    const uint32_t i = probe(s, bssid);
    return s->slots[i].used ? &s->slots[i] : NULL;
}

uint32_t svy_survey_changed_since(const svy_survey_t *s, uint32_t since,
                                  const svy_ap_t **out, uint32_t limit, bool *more)
{
    *more = false;
    /* Walk back from the newest change to the first entry with seq > since. */
    uint16_t start = SVY_SURVEY_NONE;
    for (uint16_t i = s->newest; i != SVY_SURVEY_NONE; i = s->slots[i].prev) {
        if ((int32_t)(s->slots[i].seq - since) <= 0) {
            break;
        }
        start = i;
    }
    uint32_t n = 0u;
    for (uint16_t i = start; i != SVY_SURVEY_NONE; i = s->slots[i].next) {
        if (n == limit) {
            *more = true;
            break;
        }
        out[n++] = &s->slots[i];
    }
    return n;
}

bool svy_ap_estimate(const svy_ap_t *ap, int32_t *lat_e7, int32_t *lon_e7)
{
    if (ap->w_sum <= 0.0) {
        return false;
    }
    *lat_e7 = (int32_t)lround(ap->w_lat / ap->w_sum);
    *lon_e7 = (int32_t)lround(ap->w_lon / ap->w_sum);
    return true;
}

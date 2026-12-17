#include "svy_record.h"

#include "svy_le.h"

#include <string.h>

/* Field offsets, docs/session-format.md "Record (80 bytes)". */
enum {
    OFF_TYPE = 0,
    OFF_FLAGS = 1,
    OFF_CHANNEL = 2,
    OFF_RSSI = 3,
    OFF_UNIX = 4,
    OFF_MS = 8,
    OFF_AUTH = 10,
    OFF_CIPHER = 11,
    OFF_PHY = 12,
    OFF_SATS = 13,
    OFF_SSID_LEN = 14,
    OFF_SECOND = 15,
    OFF_LAT = 16,
    OFF_LON = 20,
    OFF_ALT = 24,
    OFF_HDOP = 28,
    OFF_SPEED = 30,
    OFF_BSSID = 32,
    OFF_COURSE = 38,
    OFF_SSID = 40,
    OFF_UPTIME = 72,
    OFF_SEQ = 76,
    OFF_END = 80,
};

_Static_assert(OFF_END == SVY_RECORD_SIZE, "record layout must be 80 bytes");
_Static_assert(OFF_SSID + SVY_SSID_MAX == OFF_UPTIME, "SSID field is 32 bytes");

void svy_record_encode(const svy_record_t *rec, uint8_t out[SVY_RECORD_SIZE])
{
    memset(out, 0, SVY_RECORD_SIZE);
    const uint8_t ssid_len = rec->ssid_len > SVY_SSID_MAX ? (uint8_t)SVY_SSID_MAX : rec->ssid_len;
    out[OFF_TYPE] = rec->type;
    out[OFF_FLAGS] = rec->flags;
    out[OFF_CHANNEL] = rec->channel;
    out[OFF_RSSI] = (uint8_t)rec->rssi;
    svy_le_put_u32(&out[OFF_UNIX], rec->unix_s);
    svy_le_put_u16(&out[OFF_MS], rec->ms);
    out[OFF_AUTH] = rec->auth;
    out[OFF_CIPHER] = rec->cipher;
    out[OFF_PHY] = rec->phy;
    out[OFF_SATS] = rec->sats;
    out[OFF_SSID_LEN] = ssid_len;
    out[OFF_SECOND] = rec->second;
    svy_le_put_u32(&out[OFF_LAT], (uint32_t)rec->lat_e7);
    svy_le_put_u32(&out[OFF_LON], (uint32_t)rec->lon_e7);
    svy_le_put_u32(&out[OFF_ALT], (uint32_t)rec->alt_dm);
    svy_le_put_u16(&out[OFF_HDOP], rec->hdop_centi);
    svy_le_put_u16(&out[OFF_SPEED], rec->speed_dkmh);
    memcpy(&out[OFF_BSSID], rec->bssid, 6u);
    svy_le_put_u16(&out[OFF_COURSE], rec->course_cdeg);
    memcpy(&out[OFF_SSID], rec->ssid, ssid_len);
    svy_le_put_u32(&out[OFF_UPTIME], rec->uptime_ms);
    svy_le_put_u32(&out[OFF_SEQ], rec->seq);
}

bool svy_record_decode(const uint8_t in[SVY_RECORD_SIZE], svy_record_t *rec)
{
    const uint8_t type = in[OFF_TYPE];
    if (type < SVY_REC_OBS || type > SVY_REC_MARK || in[OFF_SSID_LEN] > SVY_SSID_MAX) {
        return false;
    }
    memset(rec, 0, sizeof(*rec));
    rec->type = type;
    rec->flags = in[OFF_FLAGS];
    rec->channel = in[OFF_CHANNEL];
    rec->rssi = (int8_t)in[OFF_RSSI];
    rec->unix_s = svy_le_get_u32(&in[OFF_UNIX]);
    rec->ms = svy_le_get_u16(&in[OFF_MS]);
    rec->auth = in[OFF_AUTH];
    rec->cipher = in[OFF_CIPHER];
    rec->phy = in[OFF_PHY];
    rec->sats = in[OFF_SATS];
    rec->ssid_len = in[OFF_SSID_LEN];
    rec->second = in[OFF_SECOND];
    rec->lat_e7 = (int32_t)svy_le_get_u32(&in[OFF_LAT]);
    rec->lon_e7 = (int32_t)svy_le_get_u32(&in[OFF_LON]);
    rec->alt_dm = (int32_t)svy_le_get_u32(&in[OFF_ALT]);
    rec->hdop_centi = svy_le_get_u16(&in[OFF_HDOP]);
    rec->speed_dkmh = svy_le_get_u16(&in[OFF_SPEED]);
    memcpy(rec->bssid, &in[OFF_BSSID], 6u);
    rec->course_cdeg = svy_le_get_u16(&in[OFF_COURSE]);
    memcpy(rec->ssid, &in[OFF_SSID], rec->ssid_len);
    rec->uptime_ms = svy_le_get_u32(&in[OFF_UPTIME]);
    rec->seq = svy_le_get_u32(&in[OFF_SEQ]);
    return true;
}

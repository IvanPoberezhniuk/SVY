#include "svy_ble_status.h"

#include "svy_le.h"

#include <string.h>

/* Field offsets, docs/ble-gatt.md. */
enum {
    ST_VERSION = 0,
    ST_GPS = 1,
    ST_SATS = 2,
    ST_FLAGS = 3,
    ST_LAT = 4,
    ST_LON = 8,
    ST_AP_COUNT = 12,
    ST_HDOP = 14,
    ST_STORAGE = 16,
    ST_REC = 17,
    ST_SESSION = 18,
    ST_END = 20,
};

enum {
    AP_VERSION = 0,
    AP_BSSID = 1,
    AP_RSSI = 7,
    AP_CHANNEL = 8,
    AP_AUTH = 9,
    AP_FLAGS = 10,
    AP_COUNT = 11,
    AP_LAST_UNIX = 13,
    AP_BEST_LAT = 17,
    AP_BEST_LON = 21,
    AP_SSID_LEN = 25,
    AP_SSID = 26,
};

_Static_assert(ST_END == SVY_BLE_STATUS_LEN, "status is 20 bytes");
_Static_assert(AP_SSID == SVY_BLE_AP_FIXED_LEN, "SSID follows the fixed part");

void svy_ble_status_encode(const svy_ble_status_in_t *in, uint8_t out[SVY_BLE_STATUS_LEN])
{
    out[ST_VERSION] = SVY_BLE_STATUS_VERSION;
    out[ST_GPS] = in->gps_status;
    out[ST_SATS] = in->sats;
    out[ST_FLAGS] = in->flags;
    svy_le_put_u32(&out[ST_LAT], (uint32_t)in->lat_e7);
    svy_le_put_u32(&out[ST_LON], (uint32_t)in->lon_e7);
    svy_le_put_u16(&out[ST_AP_COUNT], in->ap_count > 0xFFFFu ? (uint16_t)0xFFFFu : (uint16_t)in->ap_count);
    svy_le_put_u16(&out[ST_HDOP], in->hdop_centi);
    out[ST_STORAGE] = in->storage_pct > 100u ? 100u : in->storage_pct;
    out[ST_REC] = in->rec_state;
    svy_le_put_u16(&out[ST_SESSION], (uint16_t)in->session_id);
}

bool svy_ble_op_valid(uint8_t op)
{
    switch ((svy_ble_op_t)op) {
    case SVY_BLE_OP_SCAN_START:
    case SVY_BLE_OP_SCAN_STOP:
    case SVY_BLE_OP_NEW_SESS:
    case SVY_BLE_OP_CLOSE_SESS:
    case SVY_BLE_OP_MARK:
        return true;
    }
    return false;
}

size_t svy_ble_ap_encode(const svy_ap_t *ap, uint8_t *out, size_t cap)
{
    if (cap < SVY_BLE_AP_FIXED_LEN) {
        return 0u;
    }
    size_t ssid_len = ap->ssid_len > SVY_SSID_MAX ? SVY_SSID_MAX : ap->ssid_len;
    uint8_t flags = (uint8_t)(((ap->flags & SVY_AP_F_HIDDEN) != 0u ? SVY_BLE_AP_F_HIDDEN : 0u) |
                              ((ap->flags & SVY_AP_F_HAS_BEST) != 0u ? SVY_BLE_AP_F_HAS_BEST : 0u));
    if (SVY_BLE_AP_FIXED_LEN + ssid_len > cap) {
        ssid_len = cap - SVY_BLE_AP_FIXED_LEN;
        flags |= SVY_BLE_AP_F_SSID_CUT;
    }
    out[AP_VERSION] = SVY_BLE_AP_VERSION;
    memcpy(&out[AP_BSSID], ap->bssid, 6u);
    out[AP_RSSI] = (uint8_t)ap->rssi_max;
    out[AP_CHANNEL] = ap->channel;
    out[AP_AUTH] = ap->auth;
    out[AP_FLAGS] = flags;
    svy_le_put_u16(&out[AP_COUNT], ap->count > 0xFFFFu ? (uint16_t)0xFFFFu : (uint16_t)ap->count);
    svy_le_put_u32(&out[AP_LAST_UNIX], ap->last_unix);
    svy_le_put_u32(&out[AP_BEST_LAT], (uint32_t)ap->best_lat_e7);
    svy_le_put_u32(&out[AP_BEST_LON], (uint32_t)ap->best_lon_e7);
    out[AP_SSID_LEN] = (uint8_t)ssid_len;
    memcpy(&out[AP_SSID], ap->ssid, ssid_len);
    return SVY_BLE_AP_FIXED_LEN + ssid_len;
}

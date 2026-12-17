#include "svy_ble_status.h"

#include "svy_le.h"

#include <string.h>

void svy_ble_status_encode(const svy_ble_status_in_t *in, uint8_t out[SVY_BLE_STATUS_LEN])
{
    out[0] = SVY_BLE_STATUS_VERSION;
    out[1] = in->gps_status;
    out[2] = in->sats;
    out[3] = in->flags;
    svy_le_put_u32(&out[4], (uint32_t)in->lat_e7);
    svy_le_put_u32(&out[8], (uint32_t)in->lon_e7);
    svy_le_put_u16(&out[12], in->ap_count > 0xFFFFu ? (uint16_t)0xFFFFu : (uint16_t)in->ap_count);
    svy_le_put_u16(&out[14], in->hdop_centi);
    out[16] = in->storage_pct > 100u ? 100u : in->storage_pct;
    out[17] = in->rec_state;
    svy_le_put_u16(&out[18], (uint16_t)in->session_id);
}

bool svy_ble_op_valid(uint8_t op)
{
    return op == SVY_BLE_OP_SCAN_START || op == SVY_BLE_OP_SCAN_STOP || op == SVY_BLE_OP_NEW_SESS ||
           op == SVY_BLE_OP_CLOSE_SESS || op == SVY_BLE_OP_MARK;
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
    out[0] = SVY_BLE_AP_VERSION;
    memcpy(&out[1], ap->bssid, 6u);
    out[7] = (uint8_t)ap->rssi_max;
    out[8] = ap->channel;
    out[9] = ap->auth;
    out[10] = flags;
    svy_le_put_u16(&out[11], ap->count > 0xFFFFu ? (uint16_t)0xFFFFu : (uint16_t)ap->count);
    svy_le_put_u32(&out[13], ap->last_unix);
    svy_le_put_u32(&out[17], (uint32_t)ap->best_lat_e7);
    svy_le_put_u32(&out[21], (uint32_t)ap->best_lon_e7);
    out[25] = (uint8_t)ssid_len;
    memcpy(&out[26], ap->ssid, ssid_len);
    return SVY_BLE_AP_FIXED_LEN + ssid_len;
}

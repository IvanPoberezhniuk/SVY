/* Host tests for svy_ble_status.c (docs/ble-gatt.md, Status characteristic). */
#include "svy_ble_status.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_layout(void)
{
    const svy_ble_status_in_t in = {
        .lat_e7 = 504501300,
        .lon_e7 = -305234700,
        .ap_count = 1234u,
        .session_id = 0x00012345u,
        .hdop_centi = 85u,
        .gps_status = 3u,
        .sats = 11u,
        .flags = SVY_BLE_F_SCANNING | SVY_BLE_F_KEY_SET,
        .storage_pct = 42u,
        .rec_state = 1u,
    };
    uint8_t out[SVY_BLE_STATUS_LEN];
    memset(out, 0xAA, sizeof(out));
    svy_ble_status_encode(&in, out);
    const uint8_t expect[SVY_BLE_STATUS_LEN] = {
        0x01, 0x03, 0x0B, 0x09,
        0x34, 0x14, 0x12, 0x1E,       /* 504501300 = 0x1E121434 */
        0xF4, 0x7C, 0xCE, 0xED,       /* -305234700 = 0xEDCE7CF4 */
        0xD2, 0x04,                   /* 1234 */
        0x55, 0x00,                   /* 85 */
        0x2A, 0x01,
        0x45, 0x23,                   /* low 16 bits of the session id */
    };
    assert(memcmp(out, expect, sizeof(expect)) == 0);
}

static void test_saturation(void)
{
    const svy_ble_status_in_t in = {.ap_count = 70000u, .storage_pct = 250u};
    uint8_t out[SVY_BLE_STATUS_LEN];
    svy_ble_status_encode(&in, out);
    assert(out[12] == 0xFF && out[13] == 0xFF);
    assert(out[16] == 100u);
}

static void test_opcodes(void)
{
    assert(svy_ble_op_valid(SVY_BLE_OP_SCAN_START) && svy_ble_op_valid(SVY_BLE_OP_MARK));
    assert(!svy_ble_op_valid(0x00u) && !svy_ble_op_valid(0x03u) && !svy_ble_op_valid(0x04u));
    assert(!svy_ble_op_valid(0x08u));
}

static void test_ap_record(void)
{
    svy_ap_t ap;
    memset(&ap, 0, sizeof(ap));
    const uint8_t bssid[6] = {0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff};
    memcpy(ap.bssid, bssid, 6u);
    ap.rssi_max = -58;
    ap.channel = 6u;
    ap.auth = 3u;
    ap.flags = SVY_AP_F_HAS_BEST;
    ap.count = 70000u;
    ap.last_unix = 1797408000u;          /* 0x6B224500 */
    ap.best_lat_e7 = 504501300;
    ap.best_lon_e7 = -305234700;
    ap.ssid_len = 4u;
    memcpy(ap.ssid, "Cafe", 4u);

    uint8_t out[SVY_BLE_AP_MAX_LEN];
    assert(svy_ble_ap_encode(&ap, out, sizeof(out)) == 30u);
    const uint8_t expect[30] = {
        0x01, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff,
        0xC6, 0x06, 0x03, 0x02,            /* rssi -58, ch 6, auth 3, has_best */
        0xFF, 0xFF,                        /* count saturated */
        0x00, 0x45, 0x22, 0x6B,            /* last_unix */
        0x34, 0x14, 0x12, 0x1E,
        0xF4, 0x7C, 0xCE, 0xED,
        0x04, 'C', 'a', 'f', 'e',
    };
    assert(memcmp(out, expect, sizeof(expect)) == 0);

    /* Default ATT MTU 23 -> 20 bytes: too small. MTU 31 -> 28 bytes: 2 SSID bytes. */
    assert(svy_ble_ap_encode(&ap, out, 20u) == 0u);
    assert(svy_ble_ap_encode(&ap, out, 28u) == 28u);
    assert(out[25] == 2u && (out[10] & SVY_BLE_AP_F_SSID_CUT) != 0u);
    assert(out[26] == 'C' && out[27] == 'a');

    ap.flags = SVY_AP_F_HIDDEN;
    ap.ssid_len = 0u;
    assert(svy_ble_ap_encode(&ap, out, sizeof(out)) == 26u && out[10] == SVY_BLE_AP_F_HIDDEN);
}

int main(void)
{
    test_layout();
    test_saturation();
    test_opcodes();
    test_ap_record();
    puts("test_ble_status: OK");
    return 0;
}

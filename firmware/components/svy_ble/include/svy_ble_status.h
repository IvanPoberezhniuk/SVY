#ifndef SVY_BLE_STATUS_H
#define SVY_BLE_STATUS_H

/* BLE Status (20 B) and AP feed records (docs/ble-gatt.md). Pure C,
 * host-tested in Tests/esp32/test_ble_status.c. */

#include "svy_survey.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define SVY_BLE_STATUS_LEN 20u
#define SVY_BLE_STATUS_VERSION 1u

#define SVY_BLE_F_SCANNING     0x01u
#define SVY_BLE_F_RECORDING    0x02u
#define SVY_BLE_F_USB_HOST     0x04u   /* a USB host is attached (was: SoftAP on) */
#define SVY_BLE_F_KEY_SET      0x08u
#define SVY_BLE_F_SURVEY_FULL  0x10u
#define SVY_BLE_F_STORAGE_HIGH 0x20u

/* Control opcodes. 0x03/0x04 (SoftAP on/off) are retired and rejected. */
typedef enum {
    SVY_BLE_OP_SCAN_START = 0x01,
    SVY_BLE_OP_SCAN_STOP = 0x02,
    SVY_BLE_OP_NEW_SESS = 0x05,
    SVY_BLE_OP_CLOSE_SESS = 0x06,
    SVY_BLE_OP_MARK = 0x07,
} svy_ble_op_t;

typedef struct {
    int32_t lat_e7;
    int32_t lon_e7;
    uint32_t ap_count;         /* saturated to 65535 */
    uint32_t session_id;       /* low 16 bits sent */
    uint16_t hdop_centi;
    uint8_t gps_status;        /* svy_gps_status_t */
    uint8_t sats;
    uint8_t flags;             /* SVY_BLE_F_* */
    uint8_t storage_pct;
    uint8_t rec_state;         /* svy_rec_state_t */
} svy_ble_status_in_t;

void svy_ble_status_encode(const svy_ble_status_in_t *in, uint8_t out[SVY_BLE_STATUS_LEN]);

/* True for an opcode the Control characteristic accepts. */
bool svy_ble_op_valid(uint8_t op);

/* AP feed record (one notification per AP). */
#define SVY_BLE_AP_VERSION   1u
#define SVY_BLE_AP_FIXED_LEN 26u
#define SVY_BLE_AP_MAX_LEN   (SVY_BLE_AP_FIXED_LEN + SVY_SSID_MAX)
#define SVY_BLE_AP_F_HIDDEN    0x01u
#define SVY_BLE_AP_F_HAS_BEST  0x02u
#define SVY_BLE_AP_F_SSID_CUT  0x04u   /* SSID truncated to fit the ATT MTU */

/* Encodes `ap` into at most `cap` bytes (ATT MTU - 3), truncating the SSID
 * if needed. Returns the length, or 0 if cap < SVY_BLE_AP_FIXED_LEN. */
size_t svy_ble_ap_encode(const svy_ap_t *ap, uint8_t *out, size_t cap);

#endif /* SVY_BLE_STATUS_H */

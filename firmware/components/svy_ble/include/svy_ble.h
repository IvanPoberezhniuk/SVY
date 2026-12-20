#ifndef SVY_BLE_H
#define SVY_BLE_H

/* NimBLE peripheral with the SVY Control service (docs/ble-gatt.md):
 * Status (read/notify, 20 B), Control (write, opcodes) and the live AP feed
 * (notify). Every characteristic needs an encrypted, authenticated (passkey)
 * link.
 *
 * Bluetooth is OFF at boot so the radio belongs to the scanner. The BOOT
 * button turns it on (svy_ble_set_enabled): the controller and host start,
 * the payload advertises, and scanning keeps running (slower, shared radio).
 * It turns off again on the next press, or after 3 min without a connection.
 * Off means nimble_port_deinit: controller disabled, no BLE airtime at all.
 *
 * Control writes are queued and executed by svy_ble_process() in the main
 * task, so slow actions (opening or closing a session touches flash) never
 * block the NimBLE host task.
 *
 * Failure behaviour: if the controller or host fails to start,
 * svy_ble_set_enabled returns the error and the rest of the payload runs without
 * BLE. Pairing failures disconnect the peer. */

#include "svy_app.h"

#include "esp_err.h"

#include <stdbool.h>

/* Queue and name only; no radio. Call once at boot. */
esp_err_t svy_ble_init(void);
/* Main task only. On failure Bluetooth stays off and the error is returned. */
esp_err_t svy_ble_set_enabled(bool on);
bool svy_ble_enabled(void);
void svy_ble_notify_status(const svy_status_t *st);
/* Executes queued Control opcodes, streams the AP feed and applies the idle
 * timeout; call from the main loop every 50 ms. */
void svy_ble_process(void);

#endif /* SVY_BLE_H */

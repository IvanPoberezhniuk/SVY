---
name: svy-ble
description: TRIGGER when working on SVY Bluetooth LE — the NimBLE GATT service (svy_ble), status/control characteristics, pairing/bonding/passkey, advertising, the live AP feed, the web app's Bluetooth connection (web/src/core/link/ble.ts), or BLE/Wi-Fi coexistence.
---

# SVY BLE

The contract is `docs/ble-gatt.md` (UUIDs, 20-byte status layout, opcodes,
AP feed records). Since the SoftAP was removed (2026-12-17), BLE is the only
wireless link: status, control and live APs. Sessions, settings and the owner
key need the USB link.

## Facts

- The ESP32-S3 has BLE 5 only (no Classic). NimBLE host
  (`CONFIG_BT_NIMBLE_ENABLED`), as on the UGV (`ugv_bms_ble`).
- Web Bluetooth needs a secure context (HTTPS/localhost) and is missing
  on iOS Safari. The web app must be hosted over HTTPS (or run on localhost).

## Current design

- **Off by default (user decision 2026-12-17).** `svy_ble_init()` at boot does
  no radio work. The BOOT button (debounced by pure `svy_button.c`) calls
  `svy_ble_set_enabled()`: on = `nimble_port_init` + GATT + advertise;
  off = `nimble_port_stop` + `nimble_port_deinit` (controller disabled).
  Auto-off after 3 min without a connection. Measured: sweep 1.6 s with BLE
  off vs 3.16 s with it on, and the IDF coexistence warning disappears.
- Peripheral only, 1 connection, advertising interval 1 s, name `SVY-xxxx` (`svy_radio_device_name()`, from the MAC).
- Security: `sm_io_cap = BLE_SM_IO_CAP_DISP_ONLY`, `sm_bonding = 1`,
  `sm_mitm = 1`, `sm_sc = 1`, both key distributions ENC|ID. On
  `BLE_GAP_EVENT_PASSKEY_ACTION` with `BLE_SM_IOACT_DISP`, inject the configured
  passkey. On `BLE_GAP_EVENT_REPEAT_PAIRING`, delete the old bond and retry.
- Characteristic flags: `READ_ENC|READ_AUTHEN`, `WRITE_ENC|WRITE_AUTHEN`.
  Notifications go only to subscribed, encrypted connections.
- AP feed characteristic (`5f6d0004-...`, notify): up to 3 AP records per
  50 ms, taken from the survey change list (`seq` cursor), 26–58 bytes each
  (`svy_ble_ap_encode()`, pure). Records longer than MTU-3 get the SSID cut
  (flag b2).
- Status is built from the same `svy_app` snapshot the USB API uses
  (`svy_ble_status_encode()` is pure and host-tested).
- Control opcodes call `svy_app_*` functions, the same paths as the `svy_api`
  handlers. BLE has no logic of its own.

## Failure behavior

- NimBLE init fails → log it, continue without BLE (`status.ble.on = false`).
- Pairing fails → disconnect. No access without a bond.
- BLE never blocks scanning or recording.

## Tests

`Tests/esp32/test_ble_status.c` checks the 20-byte status layout, opcodes and AP records. On the bench, an unbonded
nRF Connect read fails with Insufficient Authentication. After the passkey, notifications
arrive at 1 Hz, AP records stream on the feed, and opcode 0x01/0x02 stop and start
scanning. **Not yet checked on hardware.**

# BLE GATT (NimBLE)

Advertised name: `SVY-xxxx` (the last two bytes of the Wi-Fi MAC). Connectable,
1 s advertising interval (low duty to leave airtime for scanning).

**Bluetooth is off by default** (controller not initialised) so the scanner
has the radio alone. A press on the BOOT button (GPIO0) turns it on: the
payload advertises, accepts pairing and bonded phones, and keeps scanning at
about half speed. It turns off on the next press, or after 3 min with no
connection (a connected phone keeps it on). While it is on, the status LED's
dark blink phase is magenta.

BLE is the cable-free link: live status, control and the AP table. Session
files, the owner key, settings and the device log need the USB link
([link-protocol.md](link-protocol.md)).

## Security

- LE Secure Connections, MITM, bonding. IO capability `DisplayOnly`: the
  device "displays" a fixed 6-digit passkey (set over USB in Settings, default
  from Kconfig `SVY_BLE_DEFAULT_PASSKEY` = 246810), and the phone enters it.
- Every characteristic needs an encrypted **and** authenticated link
  (`READ_ENC|READ_AUTHEN`, `WRITE_ENC|WRITE_AUTHEN`). An unbonded client sees
  the service but cannot read or write, and gets no notifications.
- Bonds persist in NVS (`CONFIG_BT_NIMBLE_NVS_PERSIST`). Max 3 bonds. The
  oldest is dropped when full.

## Service `SVY Control`

UUID `5f6d0001-8a3c-4b8e-9b6e-2f1c7d5a9e10`.

| Characteristic | UUID | Props | Size |
|---|---|---|---|
| Status | `5f6d0002-8a3c-4b8e-9b6e-2f1c7d5a9e10` | read, notify (1 Hz) | 20 B |
| Control | `5f6d0003-8a3c-4b8e-9b6e-2f1c7d5a9e10` | write | 1 B |
| AP feed | `5f6d0004-8a3c-4b8e-9b6e-2f1c7d5a9e10` | notify (read returns nothing) | 26–58 B |

### Status (20 bytes, little-endian)

| Offset | Size | Field | Notes |
|---:|---:|---|---|
| 0 | 1 | version | `1` |
| 1 | 1 | gps_status | 0 not present, 1 no fix, 2 fix, 3 stale |
| 2 | 1 | sats | |
| 3 | 1 | flags | b0 scanning, b1 recording, b2 USB host attached, b3 key set, b4 survey full, b5 storage ≥ 90 %, b6–b7 reserved (0) |
| 4 | 4 | lat_e7 | i32 |
| 8 | 4 | lon_e7 | i32 |
| 12 | 2 | ap_count | u16, saturating |
| 14 | 2 | hdop_centi | u16, `0xFFFF` = unknown |
| 16 | 1 | storage_pct | 0..100 |
| 17 | 1 | rec_state | 0 off, 1 recording, 2 no_key, 3 no_time, 4 full, 5 error |
| 18 | 2 | session_id | u16, low 16 bits |

Flag b2 meant "SoftAP on" and b6 "AP password is default" before the SoftAP
was removed (2026-12-17).

### Control opcodes

| Byte 0 | Action |
|---:|---|
| 0x01 | start scan |
| 0x02 | stop scan |
| 0x05 | new session (close + open) |
| 0x06 | close session (stop recording) |
| 0x07 | mark point |

0x03/0x04 (SoftAP on/off) are retired. An unknown opcode is rejected with ATT
error `0x80` (application error).

### AP feed (one notification per AP, little-endian)

After the client subscribes, the device sends every AP of the live table,
oldest change first, then each AP again whenever it changes. At most 3 per
50 ms (≤ 60 notifications/s). An AP that changes again before it was sent
moves to the end of the queue, so a busy table is coalesced, not queued.
Subscribing again starts over from the beginning.

| Offset | Size | Field | Notes |
|---:|---:|---|---|
| 0 | 1 | version | `1` |
| 1 | 6 | bssid | |
| 7 | 1 | rssi_max | i8, dBm, strongest seen |
| 8 | 1 | channel | |
| 9 | 1 | auth | `docs/session-format.md` codes |
| 10 | 1 | flags | b0 hidden SSID, b1 position valid, b2 SSID truncated |
| 11 | 2 | count | u16 sightings, saturating |
| 13 | 4 | last_unix | u32, 0 if never time-valid |
| 17 | 4 | best_lat_e7 | i32, position of the strongest sighting (valid if b1) |
| 21 | 4 | best_lon_e7 | i32 |
| 25 | 1 | ssid_len | bytes that follow |
| 26 | n | ssid | raw bytes, 0..32 |

A record needs an ATT MTU of at least 29 (26 bytes + 3); Chrome on Android
negotiates 517. With a smaller MTU the SSID is cut to fit and b2 is set. Below
29, no AP is sent. Vectors: `Tests/esp32/test_ble_status.c`, `web/test/link.test.ts`.

## Clients

- The web app (`web/`, "Bluetooth" button): Web Bluetooth. It must be served over **HTTPS**
  (for example GitHub Pages) or from `localhost`. It works in Chrome on Android and desktop.
  iOS browsers have no Web Bluetooth.
- nRF Connect (Android/iOS) as a generic fallback: subscribe to Status, write
  opcodes to Control.

---
name: svy-project-plan
description: TRIGGER when discussing the SVY survey payload's implementation phases/sequence, test methodology, or when a hardware/format/crypto/protocol choice is about to be presented as final — always cross-check against the unresolved-decisions and rejected/superseded-approaches registers here first.
---

# SVY implementation plan, test methodology, and decision registers

## Implementation sequence

### Phase 0: project brief and contracts
CLAUDE.md, skills, agents, `docs/session-format.md`, `docs/api.md`,
`docs/link-protocol.md`, `docs/ble-gatt.md`. **Deliverable:** wire contracts written before code.

### Phase 1: GPS
UART1 driver on GPIO16/15, NMEA parser ported from the UGV (`ugv_nmea.c`)
plus RMC date, GPS status/staleness, 6.4 s fix ring (64 entries), time interpolation, unix
time. **Deliverable:** console shows the fix, UTC date/time and an
interpolated position; host tests pass.

### Phase 2: scanner and survey
Per-channel passive scan state machine, sighting → interpolated position,
AP table in PSRAM, record codec. **Deliverable:** the live AP table matches
what a phone's Wi-Fi list shows; host tests pass.

### Phase 3: sealed log and PC tool
Session files on LittleFS, PSA ECDH/HKDF/GCM, `tools/svy.py`
keygen/decrypt/export, `Tests/vectors/`. **Deliverable:** a recorded session
decrypts on the PC; a flash dump shows no plaintext SSIDs.

### Phase 4: USB link and web app
(Was SoftAP + HTTP; superseded 2026-12-17, see below.) USB host link on the
CH343 port (`svy_link`, `docs/link-protocol.md`), transport-free API
(`svy_api`), hosted web app with Web Serial (live map/table, sessions,
in-browser decrypt, key setup, settings), OUI vendors, `svy.py device`.
**Deliverable:** the full flow from a browser over the USB cable.
**Status:** firmware side checked with `svy.py device`; browser ↔ board not
yet checked.

### Phase 5: BLE
GATT status/control, LE Secure Connections passkey bonding, live AP feed,
Bluetooth connection in the web app. **Deliverable:** live APs on an Android
phone over BLE and scan start/stop from it during a sweep.

### Phase 6: hardening (approval-gated)
NVS encryption (HMAC), flash encryption in development mode, Secure Boot v2,
release mode last. **Deliverable:** `espefuse summary` report and a flash dump
check. **Each eFuse step needs explicit user approval.**

### Phase 7: field validation
Bench → walk → car → flight. **Deliverable:** AP position error statistics
against a few known APs, sweep timing, battery draw, and BLE usability in
the air.

## Test methodology

For every subsystem provide: objective, test setup, instruments, procedure,
expected result, pass/fail criteria, recorded measurements, fault response,
next action.

```text
Host unit test (tools/test-host.ps1, vitest)
-> cross-language vectors (C framing / Python / JS)
-> bench with USB power (GPS at a window)
-> walk test with the payload in hand, phone connected
-> car test at 30–60 km/h
-> drone ground test (VTX + ELRS on: interference check)
-> flight
```

**Do not make the first flight test with:** an unverified power supply, a
loose GPS mount, untested key backup (a lost private key means unreadable
data), or flash-encryption release mode enabled.

## Unresolved decisions

Not yet final. Do not present these as confirmed:

- the payload's power source and BEC (drone 5 V BEC vs a separate cell);
- the antenna: onboard PCB antenna vs a u.FL external antenna (depends on the board revision);
- the mounting position relative to the VTX/ELRS antennas and the GPS clearance;
- when to move to flash-encryption release + Secure Boot (needs approval);
- the OUI vendor list: full IEEE list (~1 MB raw) vs trimmed (~200 KB gz);
- where to host the web app over HTTPS (GitHub Pages or other) for phone use;
- the channel order (even now; `adaptive` is built but off): measure with `svy.py device
  scan-test --adaptive` before changing the default. Dwell: 120 ms held up on the bench
  2026-12-19 (docs/architecture.md), but with only 7 APs; repeat somewhere busier;
- whether the USB link needs authentication (today: physical access = full control);
- 5 GHz scanning: not possible on the ESP32-S3 (2.4 GHz only). An ESP32-C5 would be needed;
- whether to add the M100-5883 compass for heading.

## Rejected or superseded approaches

Do not return to these without a documented reason:

- the RMT software-UART for GPS (`ugv_gps_rx`): it was needed on the UGV only because all
  three UARTs were taken; UART1 is free here;
- hardware-encrypted LittleFS `storage` partition: alignment trouble, and the files
  are already sealed;
- storing plaintext and encrypting on download: a captured device would leak everything;
- a symmetric key or a device-held private key for sessions: a captured
  device would decrypt its own history;
- WebCrypto (`crypto.subtle`) in the device-served UI: not available on plain
  `http://192.168.4.1`. (Moot now that the app is hosted over HTTPS; noble is
  kept because it is vector-tested and WebCrypto has no scrypt);
- HTTPS on the device with a self-signed certificate as the main path:
  browser warnings, and it doesn't fix the device-held-key problem;
- one `esp_wifi_scan_start` over all channels: a 1.5–2 s timestamp smear,
  ≈ ±15 m at 15 m/s;
- active probing as the default: it transmits and reveals the payload;
- BLE as the only phone link: no iOS Web Bluetooth, and too slow for downloads;
- taking GPS from the flight controller (MSP/CRSF): the user decided on a standalone payload.
- **a receive-only GPS link on factory settings (superseded 2026-12-18, user decision).**
  The factory NMEA + UBX output (148 sentences/s) filled 65-90 % of 115200 baud and,
  with LittleFS writes stopping the reader, overflowed the UART while recording. The
  firmware now sets the module's output (`svy_ubx.h`); see svy-gps.
- **external EEPROM/FRAM/microSD for sessions (rejected 2026-12-18):** a 32 KB EEPROM
  holds ~2 min of records; FRAM/SD add weight, wiring and connector risk. The shared-
  flash stall is solved on-chip instead (XIP from PSRAM, UART ISR in IRAM).
- **SoftAP + HTTP server as the phone/PC link (superseded 2026-12-17, user decision).**
  Bench finding: while scanning, the radio sits on the AP channel only ~30 of every
  ~270 ms (≈ 11 %), so most beacons are never sent and PCs often don't list the
  network. The user chose to keep the scanner on the radio full time and connect
  over **USB (CH343 port, app logs off) + BLE** instead. The UI becomes a hosted
  web app (HTTPS) using Web Serial and Web Bluetooth; svy_web, svy_names and
  the SoftAP config are removed. Consequence: no iPhone client (no Web
  Bluetooth / Web Serial in iOS browsers).

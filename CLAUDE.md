# GPS + Wi-Fi Survey Payload (SVY)

## What this project is

A standalone payload for an FPV drone. While the flight controller flies a
manual or programmed route, an ESP32-S3 scans 2.4 GHz Wi-Fi access points
and tags every sighting with the GPS position. The result is a geo-referenced
list of APs (SSID, BSSID, vendor, channel, security, RSSI, estimated
position). A PC or Android phone reviews the data in a hosted web app, over
the USB cable (CH343 UART0, full API) or BLE (status, control and live APs).
The payload has no Wi-Fi access point: the radio scans all the time.

Stored data is sealed to the owner's public key, so a lost or captured drone
does not give away what was collected.

The payload is **passive and standalone**. It does not talk to the flight
controller, does not transmit on behalf of the drone, and never associates
with or attacks the networks it records. Active probing is an opt-in
configuration, not the default.

`F:\ugv\controller` (ESP32-S3 AUX firmware, GPS/NMEA, host tests, docs) and
`F:\ugv\connectionApp` (control-station UI look) are reference projects. Reuse
their proven code and conventions; never modify them from here.

## How to treat information in this project

For every proposed implementation, distinguish between:

1. confirmed hardware or measured behavior;
2. current design decision;
3. recommended implementation;
4. unresolved decision;
5. future expansion.

Do not silently invent missing hardware specs or treat tentative ideas as
final decisions. When information conflicts, the newest project decision
wins. Before presenting a hardware/protocol/crypto choice as final,
cross-check it against the unresolved-decisions and rejected-approaches
registers in the `svy-project-plan` skill.

## Confirmed target architecture

```text
                       Sixspan ESP32-S3-N16R8 (16 MB flash, 8 MB PSRAM)
 HGLRC M100-5883 GPS  ┌────────────────────────────────────────────────────┐
 NMEA+UBX 115200 ────▶│ svy_gps   UART1, NMEA parser, fix ring, interpolate │
 GPIO16 RX / 15 TX    │     │                                               │
                      │     ▼                                               │
 2.4 GHz radio ──────▶│ svy_scanner  per-channel passive scan ─▶ svy_survey │
                      │                                    AP table (PSRAM) │
                      │     │ observation + track records                   │
                      │     ▼                                               │
                      │ svy_seal  ECDH-P256 → HKDF → AES-256-GCM chunks     │
                      │     ▼                                               │
                      │ LittleFS /svy/sessions/*.svy  (ciphertext only)     │
                      │                                                     │
                      │ svy_link  UART0/CH343 COBS frames ─▶ svy_api     ◀──┼── Web Serial / svy.py
                      │ svy_ble   NimBLE GATT status/control (bonded)    ◀──┼── phone (BLE)
                      └────────────────────────────────────────────────────┘

Decryption happens only off-device: in the phone browser (web UI, private key
held there) or on a PC (tools/svy.py). The device holds only the PUBLIC key.
```

Firmware: one ESP-IDF v6.0.2 project in `firmware/`, C (ESP-IDF native),
components prefixed `svy_`. Pure-C modules (no ESP-IDF headers) are
host-tested with gcc via `tools/test-host.ps1`.

## Agent response rules

1. Plaintext Wi-Fi observations never go to flash. Only the sealed session
   format in `docs/session-format.md` is written. If no owner key is set,
   recording is off, not plaintext.
2. The device stores only the owner's public key. Never add code that
   generates, stores, or receives the owner's private key on the device.
3. A session key exists only in RAM while its session is open and is zeroed
   when the session closes or fails.
4. `docs/session-format.md` is the wire contract. The C writer
   (`svy_seal_format.c`, `svy_record.c`), the Python tool (`tools/svy.py`)
   and the web decoder (`web/src/core/crypto/`) change together, and all three
   must pass `Tests/vectors/`.
5. Never burn eFuses, enable flash-encryption release mode, or enable
   Secure Boot on real hardware without explicit approval from the user in
   that conversation. These operations are irreversible.
6. Keep firmware modular. `main.c` only does init order and the top-level
   loop. Logic that can be pure C stays pure C and gets a host test.
7. No heap allocation after init in the scan/record path. Large tables are
   allocated once in PSRAM at startup.
8. Wrap-safe millisecond math (`(uint32_t)(now - then) >= period`).
9. Include failure behavior in every implementation: what happens on no GPS,
   stale GPS, full survey table, full storage, power cut mid-chunk, no owner
   key, scan failure, and radio contention.
10. Use measured data before theoretical assumptions. Show timing and size
    calculations with units.
11. Keep the scanner passive by default. Never add deauthentication, packet
    injection, association attempts, or password capture.
12. Follow `docs/code-style.md`.

For each new feature, specify: hardware interface, firmware responsibility,
storage/format impact, web/BLE exposure, failure mode, and validation
procedure.

GPS, scanner, sealed log, USB link, web app and BLE are implemented. What is
checked on hardware is in the README status table. Remaining priority:

```text
finish the bench checks (browser and BLE against the real payload)
-> NVS encryption, flash encryption (dev mode), Secure Boot (approval-gated)
-> walk, car and flight validation
```

## Build and test

```powershell
. C:\esp\v6.0.2\esp-idf\export.ps1
idf.py -C firmware build
idf.py -C firmware -p COMx flash monitor
.\tools\test-host.ps1          # gcc host tests + Python vectors
cd web; yarn install; yarn verify; yarn build
```

## Subsystem skills (loaded on demand)

Detailed specs, decisions and open questions for each subsystem live in
skills under `.claude/skills/`:

- `svy-project-plan`: phases, test methodology, unresolved decisions, rejected approaches.
- `svy-hardware`: board, pinout, GPS power, mounting, antennas, power budget.
- `svy-gps`: UART1, NMEA parser contract, staleness, fix ring and interpolation.
- `svy-wifi-scan`: per-channel scan, timing math, record fields, AP aggregation, coexistence.
- `svy-storage-crypto`: session format, key lifecycle, NVS/flash encryption, eFuse rules.
- `svy-web-ui`: USB link and API, hosted web app (Web Serial/Bluetooth), in-browser decrypt, design tokens.
- `svy-ble`: GATT layout, pairing/bonding, Web Bluetooth limits.
- `svy-code-style`: applying `docs/code-style.md` to firmware C, and the audit procedure.

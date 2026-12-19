# SVY firmware (ESP-IDF v6.0.2, ESP32-S3-N16R8)

```powershell
. C:\esp\v6.0.2\esp-idf\export.ps1
idf.py -C firmware build                 # target esp32s3 is fixed in CMakeLists.txt
idf.py -C firmware -p COMx flash        # CH343 port (UART0)
idf.py -C firmware -p COMy monitor      # native USB port: the ESP-IDF console
```

After boot, UART0 (CH343) carries only the binary host link
(`docs/link-protocol.md`, 921600 baud), not text logs. `idf.py monitor` on that
port shows garbage; use `python tools/svy.py device --port COMx logs` or the
native USB port instead. The web app is hosted separately (`web/`), not
embedded in the firmware.

## Components

| Component | Pure C / host-tested | Role |
|---|---|---|
| `svy_board` | `svy_button.c` yes | pins, firmware version, `svy_uptime_ms()`, BOOT button input and debounce, core dump summary (`svy_crash.c`) |
| `svy_gps` | `svy_nmea.c`, `svy_gps.c`, `svy_ubx.c` yes | UART1 driver task (prio 6), NMEA GGA/RMC + date, staleness, 64-fix ring, interpolation, GPS output config (UBX) |
| `svy_record` | yes | 80-byte record codec, LE helpers, `svy_secure_zero` |
| `svy_survey` | yes | BSSID hash table in PSRAM, change-ordered list, RSSI-weighted centroid |
| `svy_seal` | `svy_seal_format.c` yes | `.svy` header/frame/nonce/AAD (pure). `svy_seal_psa.c` does ECDH-P256, HKDF and AES-GCM through PSA, with a boot self-test against `Tests/vectors`. `svy_store.c` is LittleFS `/svy` (cached usage); `svy_store_probe.c` (pure) guards formatting |
| `svy_config` | — | NVS settings, owner public key, session counter |
| `minmea` | vendored (WTFPL) | NMEA field scanner used by `svy_nmea.c` |
| `svy_radio` | — | Wi-Fi STA, scan only (no SoftAP), device name `SVY-xxxx`, radio lock |
| `svy_scanner` | `svy_scan_util.c` yes | per-channel scan task (prio 5), IDF to record mapping, deferred GPS stamping |
| `svy_app` | `svy_recorder.c` yes | hub: survey, track ring, writer task + record queue, recorder state machine (pure), the single control API for USB and BLE |
| `svy_api` | `svy_api_json.c` yes | transport-free request handlers (`docs/api.md`), streamed through an output sink |
| `svy_link` | `svy_frame.c` yes | UART0 host link: COBS + CRC frames, requests to `svy_api`, 1 Hz status and log events (`docs/link-protocol.md`) |
| `svy_ble` | `svy_ble_status.c` yes | NimBLE GATT status/control/live AP feed (`docs/ble-gatt.md`), LE SC passkey, bonding |

`main/main.c` contains only the init order and the 1 Hz loop. That loop runs the BOOT button (Bluetooth on/off), the track ring, the BLE
status push and the queued BLE commands, plus the LED (magenta half-blink = Bluetooth on).

## Boot order and failure behaviour

crash summary → config (NVS) → seal init → **seal self-test** → storage mount → GPS → app → USB link →
radio → scanner → BLE init (stays off) → autostart. The BOOT button turns
Bluetooth on and off; it turns itself off after 3 min without a connection.

- Self-test fails: scanning still works, recording stays off (logged).
- Storage mount fails: recording reports `error`, and `/api/sessions` returns 503.
- No owner key: `rec.state = no_key` and nothing is written.
- BLE start fails: logged, and everything else runs.

The full failure table is in `docs/architecture.md`.

## Kconfig (`menuconfig` → SVY)

| Option | Default |
|---|---|
| `SVY_LINK_BAUD` | 921600 (UART0 host link) |
| `SVY_BLE_DEFAULT_PASSKEY` | `246810` |
| `SVY_SURVEY_SLOTS` | 16384 slots, which gives 12288 APs × 104 B ≈ 1.7 MB PSRAM |
| `SVY_SEAL_SELFTEST` | y |

Phase-6 hardening options (NVS encryption, flash encryption, Secure Boot) are
commented out in `sdkconfig.defaults`. They burn eFuses: see `docs/crypto.md`. Do not
enable them without explicit approval.

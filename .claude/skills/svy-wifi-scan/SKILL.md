---
name: svy-wifi-scan
description: TRIGGER when working on SVY Wi-Fi scanning — the per-channel scan state machine (svy_scanner), passive vs active scan, dwell/home-channel timing, mapping wifi_ap_record_t to records, AP aggregation and position estimate (svy_survey), the live AP table, or Wi-Fi/BLE radio coexistence.
---

# SVY Wi-Fi scan and survey

## Facts

- ESP32-S3 is 2.4 GHz only, channels 1–13 (country set to `"01"`, world safe,
  passive on 12–13).
- ESP-IDF v6 `wifi_scan_config_t`: `channel`, `show_hidden`, `scan_type`,
  `scan_time.passive`, `scan_time.active.{min,max}`, `home_chan_dwell_time`
  (u8 ms), `channel_bitmap`, `coex_background_scan`. Default passive dwell is
  360 ms; we use 120 ms.
- A scan needs STA mode. We run `WIFI_MODE_STA` only (no SoftAP since
  2026-12-17). STA never connects to anything.

## Current design

- **One channel per scan call.** `svy_scanner` loops over the configured channels. For each:
  `t0 = uptime`, `esp_wifi_scan_start(&{channel=n, passive, dwell})`, then wait
  for the `SCAN_DONE` event bit (timeout `dwell + 500 ms`), then
  `esp_wifi_scan_get_ap_records` into a static `wifi_ap_record_t[64]`. All
  results get `t = t0 + dwell/2` and `svy_gps_position_at(t)`.
- **Passive by default** (`flags.ACTIVE_SCAN` is clear). Active mode
  (`scan_time.active = {dwell/2, dwell}`) is a config option only, because it
  transmits probe requests.
- Estimated sweep time ≈ n_channels × dwell ≈ 13 × 120 ms ≈ 1.56 s.
  **Measured: 1606 ms with Bluetooth off (the default), ≈ 3.16 s with it on** (see Bench measurement).
- **Record mapping:** IDF `wifi_auth_mode_t` → `svy_auth_t`, ciphers →
  4-bit codes, PHY bits, hidden (`ssid[0] == 0`), second channel. Explicit
  switch tables in `svy_scanner.c`. They need the IDF enum headers, so they are not
  host-tested; check them on the bench against a phone scan. Never cast an IDF
  enum straight into the record.
- **Survey (`svy_survey.c`, pure):** an open-addressing hash on BSSID,
  `CONFIG_SVY_SURVEY_SLOTS` = 16384 slots filled to 3/4 = 12288 APs
  (sizeof(svy_ap_t) = 104 B, so 1664 KB PSRAM, allocated once; the boot log confirms it). Each entry keeps the SSID, channel,
  auth/cipher/phy, max RSSI and its position, first/last unix, count, the
  weighted centroid sums (double, weight `10^((rssi+100)/20)`, only
  `POS_VALID` sightings), and `seq` (global change counter) for the
  `/api/live/aps?since=` deltas and the BLE AP feed. When full, new BSSIDs are dropped and counted.
- Every sighting also becomes an OBS record for the sealed log, whether or not
  the survey had room.

## Bench measurement

The first three points are from 2026-12-16 (first boot, indoors, BLE advertising and the
since removed SoftAP on). The current setup is the 2026-12-17 "Bluetooth off" one.

- Firmware 0.1.0, passive, dwell 120 ms, home 30 ms, ch 1–13.
- Channel step ≈ 270 ms (from the log timestamps), so a sweep is **≈ 3.3 s**, not 1.95 s.
  Per-channel overhead is ≈ 120 ms on top of dwell + home.
- 8 distinct APs after 30 s, but only ≈ 4.4 sightings per sweep (35 obs / 8 sweeps):
  most APs are missed on most sweeps.
- With BT enabled, ESP-IDF warns on every channel: "Should use default passive scan
  time parameter for WiFi scan when Bluetooth is enabled". Under coexistence Wi-Fi
  gets only part of the airtime, so a 120 ms dwell often misses a 102.4 ms beacon.
- 2026-12-17, SoftAP removed (STA only, no home dwell), BLE on: sweep
  ≈ 3164 ms, and the coexistence warning still prints ≈ 4 times a second. So
  the extra time comes from BLE coexistence, not the home channel.
- 2026-12-17, Bluetooth off by default (BOOT button turns it on): sweep
  **1606 ms** (≈ 1.56 s theoretical), no coexistence warnings, ≈ 5 sightings
  per sweep (13 APs indoors).
- **Still open:** a longer dwell (fewer misses, longer sweep) or keep 120 ms. Measure the hit rate at 120 / 240 / 360 ms against a
  phone's AP list before choosing.

## Channel order and scan-test (2026-12-19)

- `svy_scan_sched.c` (pure, `test_scan_sched.c`) picks the next channel. Even order is the
  default; config `adaptive` visits busy channels more often. Rules and bounds:
  `docs/architecture.md`, "Channel order". A sweep = every enabled channel visited at least once.
- `svy.py device scan-test` compares dwell times and orders. **No bench result yet**; keep
  120 ms and even order until there is one.

## Coexistence

Only Wi-Fi scan and BLE share the radio; the USB link does not use it.
There is no home channel (no SoftAP), so `home_chan_dwell_time` is unused.
BLE coexists via the IDF coexistence scheduler. Set `coex_background_scan` only
if BLE connection drops show up in testing.

## Failure behavior

- `esp_wifi_scan_start` fails → count `scan.errors`, wait 500 ms, next channel.
- SCAN_DONE timeout → `esp_wifi_scan_stop`, count, continue.
- More than 64 APs on one channel → the strongest 64 are kept (IDF returns them sorted), and the
  overflow is counted.

## Tests

`Tests/esp32/test_survey.c` (insert/update/centroid/full table/since-delta)
and `test_record.c` (codec offsets, round trip, SSID with NUL/0xFF bytes,
auth/cipher mapping).

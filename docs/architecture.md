# Architecture

## Runtime topology

```text
           GPS UART1 (GPIO16 RX)                 2.4 GHz radio (time-shared)
                  |                              /                    \
             [gps task, prio 6]         Wi-Fi scan (STA only)      BLE (NimBLE)
                  |                              |                      |
   fix ring (5 s, 10 Hz) ── position_at(t) ──▶ [scanner task, prio 5]   |
                  |                              |  per channel: SCAN_DONE
                  |                              v                      |
                  |                    svy_app_on_sighting()            |
                  |                     /                 \             |
                  |          svy_survey (PSRAM)      svy_seal writer    |
                  |           AP table, mutex        chunk buffer, mutex|
                  |                 ^                     |  every 5 s / full
   [app task, 1 Hz] track point ────┴─────────────────────┤             |
   status snapshot ──▶ BLE status notify, AP feed         v             |
                                                  LittleFS /svy/sessions|
   [link task] UART0 (CH343 USB) ◀── PC/phone browser (Web Serial) or svy.py
               COBS frames → svy_api (same routes as docs/api.md)
   [NimBLE] status/control/AP feed ◀── phone (Web Bluetooth) ───────────┘
            OFF by default; BOOT button turns it on (3 min idle → off)
   console: native USB-Serial-JTAG (GPIO19/20); logs also go out as EVT_LOG
```

The payload has no Wi-Fi access point. The radio scans all the time; the
phone or PC connects over the USB cable (full API, `docs/link-protocol.md`)
or over BLE (status, control and live APs, `docs/ble-gatt.md`). Bluetooth
is off at boot (controller not even initialised) so the scanner has the
radio alone; pressing the BOOT button turns it on for pairing or a check,
and it turns off on the next press or after 3 min without a connection.

All shared state goes through `svy_app` (one mutex per resource: survey,
seal writer, status snapshot). The pure-C modules (`svy_nmea`, `svy_gps`,
`svy_survey`, `svy_record`, `svy_seal_format`) do not lock. Their callers do.

## Tasks

| Task | Prio | Stack | Period / trigger |
|---|---:|---:|---|
| `gps` | 6 | 4 KB | UART1 events, ~600 B per 100 ms burst |
| `scanner` | 5 | 6 KB | one `esp_wifi_scan_start` per channel, waits for `WIFI_EVENT_SCAN_DONE` |
| `app` | 4 | 6 KB | 1 Hz: track point, flush check, status snapshot, BLE notify, LED |
| `link` | 4 | 6 KB | UART0 RX frames (request driven), 1 Hz status event and log forwarding while a host is attached |
| NimBLE host | IDF | IDF | event driven |

## Scan timing

Per channel: `dwell_ms` listening (default 120 ms). There is no home
channel to return to, so 13 channels give 1.56 s per sweep in theory.
**Measured on the bench (2026-12-17), Bluetooth off: ≈ 1.6 s per sweep
(`last_sweep_ms` 1606), no coexistence warnings.** With Bluetooth on it was
≈ 3.16 s, because coexistence gives BLE its slots. The beacon interval is usually 102.4 ms, so a 120 ms passive dwell catches at least
one beacon from each AP in range on that channel.

Every result is stamped with the channel's mid-dwell time
`t = start + dwell/2`. Its position is interpolated from the two GPS fixes
around `t` (10 Hz → fixes 100 ms apart). At 15 m/s the error from timing alone is
about ±0.9 m (60 ms × 15 m/s), well under GPS error. A whole-sweep stamp would
be ±15 m.

## Radio coexistence

One 2.4 GHz radio is shared by Wi-Fi scan and BLE. ESP-IDF coexistence
time-slices them. The SoftAP was removed (2026-12-17): while scanning, it was
on its own channel only ≈ 30 ms of every ≈ 270 ms, so most of its beacons were
never sent and PCs often could not see it. The USB link does not use the
radio at all.

Decision (2026-12-17, user): Bluetooth is off while scanning by default and
only turned on with the BOOT button. With it on, scanning continues at about
half speed (≈ 3.2 s per sweep) and IDF logs a coexistence warning about
4 times a second.

## Failure behavior

| Failure | Behavior |
|---|---|
| No GPS module / no valid sentences | Scanning continues. Records have no `POS_VALID`/`TIME_VALID`. The status shows `not_present`. |
| GPS stale (> 2 s without a valid sentence) | As no fix. The last position is kept but not marked valid. |
| No GPS time yet | Recording waits up to 60 s for time (`no_time`), then opens with `created_unix = 0`. Records carry `uptime_ms`. |
| No owner key | `rec.state = no_key`. Nothing is written. The live table works. |
| Survey table full (8192 APs) | New BSSIDs are counted as dropped and not added. Existing ones still update. Sealed recording continues (every sighting is still logged). |
| Storage ≥ 98 % | Close the session with FINAL, `rec.state = full`, keep scanning live. |
| Write/fsync error | Zero the key, `rec.state = error`, retry opening a new session after 30 s. |
| Power cut | At most one open chunk (≤ 5 s) is lost. The reader reports `open`/`truncated`. |
| Scan start fails | Count the error, wait 500 ms, continue with the next channel. |
| USB link / BLE failures | Isolated. They never stop scan or record. Bad frames are counted (`link.rx_errors`) and dropped. With no frame for 5 s the host counts as detached. |
| Watchdog | Task WDT on `gps`, `scanner`, `app`. On reset, a new session is opened. |

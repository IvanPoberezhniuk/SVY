# Architecture

## Runtime topology

```text
           GPS UART1 (GPIO16 RX)                 2.4 GHz radio (time-shared)
                  |                              /                    \
             [gps task, prio 6]         Wi-Fi scan (STA only)      BLE (NimBLE)
                  |                              |                      |
   fix ring (6.4 s, 10 Hz) ─ position_at(t) ─▶ [scanner task, prio 5]   |
                  |                              |  per channel: SCAN_DONE
                  |                              v  (one channel later)  |
                  |                    svy_app_on_sighting()            |
                  |                     /                 \             |
                  |          svy_survey (PSRAM)      record queue (PSRAM)|
                  |           AP table, mutex             v             |
                  |                 ^           [svy_writer task, prio 3]|
                  |                 |            svy_recorder + seal,   |
   [main task, 1 Hz] track ring ────┘            1 Hz tick, every 5 s / full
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
recorder; a spinlock for the published recorder snapshot). The scanner only
enqueues records; sealing and fsync run in `svy_writer`, so a slow flash
write never stalls scanning, and status readers never wait for a write. The
pure-C modules (`svy_nmea`, `svy_gps`, `svy_survey`, `svy_record`,
`svy_seal_format`, `svy_recorder`, `svy_scan_util`, `svy_store_probe`) do not
lock. Their callers do.

## Flash and the cache (ESP32-S3-N16R8)

Code, rodata and the LittleFS sessions share one flash chip, and flash and
PSRAM share one cache. Without help, every LittleFS read/write/erase turns
the cache off: every task not in IRAM stops on both cores and non-IRAM
interrupts wait. That overflowed the GPS UART while recording (measured
2026-12-18: +1-2 overflows every ~6 s, 46 checksum errors in 2 min). Fixes
(2026-12-18):

- `CONFIG_SPIRAM_XIP_FROM_PSRAM`: code and rodata are copied to PSRAM at boot
  and run from there, so flash operations leave the cache on.
- `CONFIG_UART_ISR_IN_IRAM` and an 8 KB GPS RX ring: margin if a stall comes
  from somewhere else.
- Flash in QIO mode; the storage usage walk (47-226 ms of reads) runs only
  after mount/close/delete, not every 30 s.
- GPS output trimmed to ~4.7 KB/s (`svy_ubx.h`) instead of 65-90 % of the line.

Measured after: 0 overflows and 0 NMEA errors over 2 min of recording.

## Tasks

| Task | Prio | Stack | Period / trigger |
|---|---:|---:|---|
| `gps` | 6 (core 1) | 4 KB | UART1 events, ~470 B per 100 ms epoch (69 sentences/s); 8 KB RX ring, ISR in IRAM |
| `scanner` | 5 | 6 KB | one `esp_wifi_scan_start` per channel, waits for `WIFI_EVENT_SCAN_DONE` |
| `svy_writer` | 3 | 8 KB | drains the record queue (512 records, PSRAM) into the recorder; 1 Hz recorder tick (open, track record, 5 s flush, full check) |
| main | 1 | 3.5 KB | 50 ms: BOOT button, BLE ops/feed; 1 Hz: track ring, status, BLE notify, LED |
| `svy_link` | 4 | 6 KB | UART0 RX frames (request driven), 1 Hz status event and log forwarding while a host is attached |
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
around `t` (10 Hz → fixes 100 ms apart). The results are handed on one channel
later (≥ one dwell after `t`), so the fix after `t` has usually arrived;
stamped right after the dwell they would mostly get the last fix held, not
interpolated. At 15 m/s the error from timing alone is
about ±0.9 m (60 ms × 15 m/s), well under GPS error. A whole-sweep stamp would
be ±15 m.

### Channel order

Default: every enabled channel once per sweep, in order. Option `adaptive`
(off by default, `svy_scan_sched.c`): the next channel is the one with the
highest (visits since its last scan) x weight. Weight is 1 for a quiet
channel, 2 from 0.5 APs and 3 from 3 APs per visit; it rises at once and
decays by a quarter per visit. Only APs whose own channel it is count.

Calculated, 13 channels at 120 ms, three of them busy (host test): a busy
channel comes round about twice as often as in even order. A quiet channel
waits at most 37 visits (about 4.4 s, all 12 others busy; about 66 m at
15 m/s). A failed scan counts as a visit.

**Measured 2026-12-19, even order** (bench, payload still, Bluetooth off, 3 rounds
of 60 s each, only 7 APs in range):

| Dwell | Sweep | APs found | Heard per sweep | Heard in 10 s | Sightings per AP per min |
|---:|---:|---:|---:|---:|---:|
| 120 ms | 1.60 s | 7 | 36 % | 47 % | 13.5 |
| 240 ms | 3.20 s | 5 | 41 % | 45 % | 7.6 |
| 360 ms | 4.93 s | 5 | 43 % | 45 % | 5.3 |

A longer dwell hardly raises the chance per sweep and costs sweeps, so 120 ms
stays. Few APs: repeat it somewhere busier. **The adaptive order is not measured
yet** (it needs the new firmware). To compare dwell times and orders, with
the payload still, Bluetooth off and the web app disconnected from the port:

```sh
python tools/svy.py device --port COMx scan-test --dwell 120,240,360 --adaptive
```

It runs each setting in 3 rounds of 60 s (18 min with the options above), clears the
live table, and restores the settings at the end. The column `in 10 s`
decides: the share of all APs in range that were heard at least once in a 10 s
slice. If it is interrupted by a lost cable it prints the settings to put back.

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
| GPS UART overflow | Counted (`gps.overflows`); the RX ring is still read, only the bytes that did not fit are lost. |
| GPS ignores the output config | Resent 10 s apart while UBX bytes arrive, max 5 per connection, then a warning; the factory output is parsed as before. |
| No GPS module / no valid sentences | Scanning continues. Records have no `POS_VALID`/`TIME_VALID`. The status shows `not_present`. |
| GPS stale (> 2 s without a valid sentence) | As no fix. The last position is kept but not marked valid. |
| No GPS time yet | Recording waits up to 60 s for time (`no_time`), then opens with `created_unix = 0`. Records carry `uptime_ms`. |
| No owner key | `rec.state = no_key`. Nothing is written. The live table works. |
| Survey table full (12288 APs) | New BSSIDs are counted as dropped and not added. Existing ones still update. Sealed recording continues (every sighting is still logged). |
| Storage ≥ 98 % | Close the session with FINAL, `rec.state = full`, keep scanning live. |
| Write/fsync error | Zero the key, `rec.state = error`, retry opening a new session after 30 s. |
| Writer stalled (> ~1 s of records queued) | Records that do not fit the 512-record queue are dropped and counted (`rec.dropped`). |
| Storage mount fails | Formatted only if neither superblock carries the LittleFS magic (erased or foreign). A damaged LittleFS is left alone: storage unavailable, recording `error`, live view works. |
| NVS erased while sessions exist | At boot the session counter is raised above the highest id on storage, so new sessions never collide with old files. |
| Power cut | At most one open chunk (≤ 5 s) is lost. The reader reports `open`/`truncated`. |
| Scan start fails, SCAN_DONE with an error or timeout | Count the error, free the AP list, wait 500 ms, continue with the next channel. |
| USB link / BLE failures | Isolated. They never stop scan or record. Bad frames are counted (`link.rx_errors`) and dropped. With no frame for 5 s the host counts as detached. |
| Watchdog | Task WDT (10 s, panics → reboot) on `gps`, `scanner`, `svy_writer`, `svy_link`, main. After the reboot autostart opens a new session. |
| Crash (panic, watchdog) | The panic handler writes a core dump (ELF, task stacks only) to the 64 KB `coredump` partition, then reboots. Boot logs its summary; `/api/status` shows it as `crash`; `idf.py coredump-info` reads it, `DELETE /api/coredump` erases it. Task stacks can hold recent plaintext records: unencrypted until phase 6 (decided 2026-12-18, user). |

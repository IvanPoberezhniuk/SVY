---
name: svy-gps
description: TRIGGER when working on SVY GPS input — UART1 driver, the NMEA parser (svy_nmea.c, GGA/RMC/date), GPS status/staleness, UTC→unix time, the fix ring buffer, or position interpolation for Wi-Fi sightings.
---

# SVY GPS

## Facts

- Module: HGLRC M100-5883, 115200 baud, 10 Hz, factory NMEA + UBX interleaved (UGV bench measurement 2026-11-21).
  Talkers GP/GN/GL/GA/GB/GQ.
- **Output config (decided 2026-12-18, user):** `svy_ubx.c` builds one
  UBX-CFG-VALSET (layers RAM + BBR): GGA, RMC, GSA every epoch, GSV every 10th
  (1 Hz), GLL/VTG/GNS/GST/GRS/ZDA off, UBX output off, 100 ms rate. The gps
  task sends it when the module starts talking and again (10 s apart, max 5
  per connection) while UBX bytes still arrive. Measured: 148.5 → 69
  sentences/s, 0 binary/checksum errors, 0 overflows over 2 min of recording.
- Framing ported from `F:\ugv\controller\firmware\esp32\components\ugv_gps\ugv_nmea.c`:
  it rejects bad checksums and aborts a line on a non-printable byte (UBX).
  Field parsing uses vendored **minmea** (`firmware/components/minmea`, WTFPL,
  commit c43c9e7, unmodified), only `minmea_scan` with its fixed-point
  `minmea_float`, so the parser stays pure C and integer only. Range checks
  (minutes < 60, hemisphere letters, time/date limits) are ours, on top.
  On no fix it keeps the last position. Decided 2026-12-17 (user).

## Current design

| File | Role | Pure? |
|---|---|---|
| `svy_nmea.c/.h` | byte-wise parser; GGA (pos, alt, sats, hdop, quality), RMC (pos, speed, course, **date ddmmyy**); GSV/GSA into `sky` (satellites in view, C/N0, used set, fix mode, PDOP/VDOP) for diagnostics | yes |
| `svy_gps.c/.h` | status (NOT_PRESENT/NO_FIX/FIX/STALE, stale after 2 s), fix ring (64 entries ≈ 6.4 s at 10 Hz), `svy_gps_position_at()`, `svy_time_to_unix()` | yes |
| `svy_ubx.c/.h` | UBX-CFG-VALSET frame builder and the payload's output config | yes |
| `svy_gps_uart.c` | UART1 driver install (8 KB RX ring, ISR in IRAM), `gps` task on core 1, feeds the parser under a mutex, sends the output config | ESP |

- **Epoch:** one fix entry is pushed when a GGA with a valid fix arrives. RMC
  fills speed/course/date for the next push. The ring entry timestamp is the
  `uptime_ms` when the GGA's last byte was received. The UART latency
  (≈ 60 B × 87 µs ≈ 5 ms) is ignored.
- **Interpolation:** for a time `t`, find fixes `a.t ≤ t ≤ b.t` with
  `b.t - a.t ≤ 1000 ms` and interpolate lat/lon/alt linearly (int64 math).
  If `t` is after the newest fix by ≤ 500 ms, extrapolate nothing: return the newest
  with `POS_VALID` but not `POS_INTERP`. Older than that → no valid position.
- **Unix time:** from RMC date + GGA/RMC hhmmss via days-from-civil. It is valid only after
  an RMC with status A and a date. GPS time is UTC; the NMEA output already applies leap seconds.

- **Sky view (2026-12-17):** GSV is parsed by hand (variable field count, NMEA 4.10
  signal ID last); message 1 of a (talker, signal) group replaces that group, an
  `in_view = 0` GSV empties it. A run of consecutive GSA (one per system, system
  ID in field 18, else talker or PRN range) replaces the used set. Up to 64
  satellites (`dropped` counts more). Exposed as `GET /api/gps/sky`
  (`svy_gps_get_sky()`), shown in the web Status view; never recorded.

## Failure behavior

- No bytes or no valid sentences → `NOT_PRESENT`. Scanning continues without position.
- No sentence for 2 s → `STALE`, treated as no fix. The last position is kept for display only.
- Fix lost → `NO_FIX`. Sightings are recorded without `POS_VALID`.
- UART overflow (FIFO or ring) → count it and keep reading the ring; only the
  bytes that did not fit are lost (the parser drops the cut line by checksum
  and resyncs on `$`). Never flush: the ring holds good data.
- Module ignores the config (not an M10, GPIO15 not wired) → after 5 tries the
  task logs a warning and lives with the factory output.

## Tests (`Tests/esp32/test_nmea.c`, `test_gps.c`)

The reference sentences from the UGV tests, plus: RMC date parse, a 2000-02-29 leap
day, the unix conversion of known instants, interpolation midway between fixes, a gap > 1 s
(no position), a ring wrap, and uptime wrap.

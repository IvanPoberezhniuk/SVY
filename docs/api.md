# Device API (over USB and, in part, BLE)

The payload serves no network. These requests travel over the USB link
([link-protocol.md](link-protocol.md)): a `REQ` frame carries `"<METHOD> <PATH>\n"`
plus the JSON body, and the response carries the status code and the JSON (or
the binary session file) shown here. BLE carries only the status, control
opcodes and the live AP feed ([ble-gatt.md](ble-gatt.md)).

All JSON is UTF-8. SSIDs are JSON-escaped, and non-UTF-8 bytes are sent as
`\u00XX` code points (the raw bytes stay exact in the sealed files). Errors
return `{"error":"<code>","detail":"..."}` with a 4xx/5xx status.

| Method | Path | Purpose |
|---|---|---|
| GET | `/ping` | `{"ok":true}`; keeps the USB host attached |
| GET | `/api/status` | device, GPS, scan, survey, recorder, storage status |
| GET | `/api/gps/sky` | satellites in view, their signal and whether the fix uses them (diagnostics) |
| GET | `/api/live/aps?since=<seq>&limit=<n>` | AP table entries changed after `seq` |
| GET | `/api/live/track?since=<seq>` | 1 Hz track points of the live session |
| GET | `/api/sessions` | list sealed session files |
| GET | `/api/sessions/<id>` | download a `.svy` file (ciphertext) |
| DELETE | `/api/sessions/<id>` | delete a closed session |
| POST | `/api/scan` | `{"run":true|false}` |
| POST | `/api/record` | `{"run":true|false}`: open a new session / close the current one |
| POST | `/api/mark` | add a MARK record at the current position |
| POST | `/api/survey/clear` | clear the live AP table (the sealed file is unaffected) |
| GET | `/api/config` | current config (secrets omitted) |
| POST | `/api/config` | partial update, see fields below |
| GET | `/api/key` | `{"set":bool,"kid":"hex","pub":"b64"}` |
| POST | `/api/key` | `{"pub":"<b64 65-byte SEC1>"}` |
| DELETE | `/api/coredump` | erase the stored core dump (after reading it with `idf.py -p COMx coredump-info`) |

## `GET /api/status`

Also pushed once per second as an `EVT_STATUS` frame while a USB host is attached.

```json
{
  "fw": "0.1.0", "uptime_ms": 123456, "heap_free": 81234, "psram_free": 7012345,
  "gps": { "status": "fix", "has_position": true, "lat": 50.4501233, "lon": 30.5234567, "alt_m": 179.0,
           "sats": 11, "hdop": 0.8, "speed_kmh": 41.5, "course_deg": 84.4,
           "utc": "2026-12-16T10:12:33Z", "time_valid": true,
           "sentences": 1234, "errors": 12, "overflows": 0,
           "err": { "binary": 12, "long": 0, "checksum": 0, "format": 0 }, "last_bad": "" },
  "scan": { "run": true, "mode": "passive", "channel": 6, "sweeps": 42,
            "obs": 1890, "last_sweep_ms": 1606, "errors": 0, "overflow": 0 },
  "survey": { "aps": 312, "seq": 5521, "capacity": 12288, "dropped": 0, "full": false },
  "rec": { "state": "recording", "session": 7, "records": 2300, "bytes": 185280,
           "chunks": 46, "elapsed_s": 754, "dropped": 0, "kid": "a1b2c3d4e5f60718" },
  "storage": { "total": 10354688, "used": 2097152 },
  "link": { "usb": true, "rx_frames": 812, "rx_errors": 0 },
  "ble": { "on": true, "connected": false },
  "crash": { "stored": false, "this_boot": false }
}
```

- `gps.status`: `not_present` | `no_fix` | `fix` | `stale`. Outside `fix`, the position is the last known one,
  and the UI greys it out.
- `gps.errors` = sum of `gps.err`: lines rejected because a non-printable byte cut them (`binary`: UBX binary
  interleaved with NMEA; 0 once the firmware has configured the module, rising means it lost the setting), too long (`long`), bad or missing `*hh` (`checksum`),
  or fields the parser refused (`format`). `last_bad` is the start of the last `format` sentence (up to 23 chars).
- `scan.sweeps`, `scan.last_sweep_ms`: a sweep ends when every enabled channel was visited at least once. With
  `adaptive` on, busy channels are visited several times in it, so it takes longer.
- `scan.overflow`: APs lost because one channel returned more than 64.
- `survey.dropped`: new BSSIDs not added because the table was full.
- `rec.elapsed_s`: seconds since the open session started (device uptime, so it
  needs no GPS time); `0` when not recording. Not in the BLE status.
- `crash`: the core dump stored by the last panic or watchdog reset. `this_boot` is true when
  this boot followed one. With `stored: true` it adds `task`, `pc`, `cause` (Xtensa EXCCAUSE),
  `vaddr`, `bt` (backtrace PCs as hex strings; decode with `xtensa-esp32s3-elf-addr2line -e
  build/svy_survey_payload.elf`) and `bt_corrupted`. The full dump: `idf.py -p COMx coredump-info`.
  It stays until `DELETE /api/coredump` or the next crash. The dump holds task stacks in
  plaintext (recent records), so erase it after reading.
- `rec.dropped`: records lost since boot because the writer queue was full
  (sealing/fsync stalled for more than ~1 s). Should stay `0`; USB only.
- `rec.state`: `off` | `recording` | `no_key` (no owner key, so nothing is
  written) | `no_time` (waiting for the first GPS time, max 60 s, then it records anyway) | `full` | `error`.

## `GET /api/gps/sky`

Satellites the GPS module reports in its GSV (in view, signal) and GSA
(used in the fix, DOPs) sentences. Diagnostics only: never recorded. The web
Status view polls it once a second while it is open. About 1.6 KB for 64
satellites, the most the firmware keeps (`dropped` counts the rest).

```json
{ "seen": true, "age_ms": 80, "fix_mode": 3, "pdop": 1.94, "hdop": 1.02, "vdop": 1.65, "dropped": 0,
  "sats": [[1, 22, 1, 42, 67, 42, 1], [3, 5, 7, 40, 120, 31, 1], [2, 65, 1, null, null, 0, 0]] }
```

- `seen`: any GSV/GSA since boot. `false` with NMEA arriving = the module has them switched off.
- `age_ms`: since the last GSV/GSA (`null` if never).
- `fix_mode`: GSA mode, 0 unknown, 1 no fix, 2 = 2D, 3 = 3D. DOPs are `null` when unknown; 99.99 = no fix.
- `sats[]`: `[system, prn, signal, elevation, azimuth, cno, used]`.
  - `system`: NMEA 4.10 ID from the GSV talker: 1 GPS (PRN 33..64 = SBAS), 2 GLONASS, 3 Galileo, 4 BeiDou, 5 QZSS, 6 NavIC.
  - `signal`: NMEA 4.10 signal ID (e.g. GPS 1 = L1 C/A, Galileo 7 = E1), 0 if the module does not send it.
  - `elevation` (deg, -90..90) and `azimuth` (deg, 0..359): `null` when the field is empty.
  - `cno`: signal, dB-Hz; 0 = in view from the almanac but not tracked.
  - `used`: 1 if the last GSA run lists the PRN for that system.

## `GET /api/live/aps`

`since` defaults to 0, and `limit` defaults to and is capped at 200. Entries come in
`seq` order. If `more` is true, call again with `since = next`.

```json
{ "seq": 5521, "next": 5400, "more": true, "aps": [
  { "bssid": "aa:bb:cc:dd:ee:ff", "ssid": "Cafe", "hidden": false,
    "ch": 6, "auth": 3, "cipher": 68, "phy": 7,
    "rssi": -58, "n": 14, "first": 1765879953, "last": 1765880011, "seq": 5399,
    "best": [50.4501233, 30.5234567], "est": [50.4500912, 30.5233101] } ] }
```

- `rssi`: the strongest RSSI seen. `best` is the position at that sighting, or `null`
  if no sighting had a fix.
- `est`: the RSSI-weighted centroid (weights `10^((rssi+100)/20)`), or `null`
  if no sighting had a fix.
- `auth`/`cipher`/`phy`: the numeric codes of `docs/session-format.md`.

## `GET /api/live/track`

`{"seq": 812, "pts": [[50.45, 30.52, 1765879953, 1], ...]}`. Each point is
`[lat, lon, unix_s, fix(0|1)]`. The ring keeps the last 3600 points (1 h);
one response carries at most 600, so ask again with the last `seq` until `pts` is empty.

## `GET /api/sessions`

```json
{ "sessions": [ { "id": 7, "bytes": 185392, "open": true, "created": 1765879953, "kid": "3f9a01c2d4e5b6a7" } ] }
```

Newest id first, at most 64 entries. `created` and `kid` come from each
file's plaintext header (`docs/session-format.md`): `created` is UTC seconds,
`0` when the session began before GPS time; `kid` is the owner key id the file
is sealed to (16 hex), `null` when the header cannot be read (file shorter than
the header, or damaged; `created` is then `0`).

## `GET /api/config` / `POST /api/config`

| Field | Type | Default | Notes |
|---|---|---|---|
| `scan_mode` | `"passive"` / `"active"` | passive | active sends probe requests |
| `dwell_ms` | 50..1500 | 120 | per-channel listen time |
| `channels` | int[] subset of 1..13 | 1..13 | |
| `adaptive` | bool | false | scan channels where APs were just heard more often ([architecture.md](architecture.md#channel-order)); absent in older firmware |
| `autostart` | bool | true | start scan + record at boot |
| `ble_passkey` | 6-digit int | Kconfig `SVY_BLE_DEFAULT_PASSKEY` | write-only |

## Status codes

`400 bad_request`, `404 not_found`, `409 busy` (deleting an open session, starting a recording after a failed seal self-test,
marking a point while not recording, starting a scan when Wi-Fi failed to start), `413 too_large` (body > 1 KB), `500 internal`,
`503 unavailable` (storage not mounted, or no memory for the AP page).

If reading a session file fails during a download, the answer stops without `RESP_END` and the host times out.

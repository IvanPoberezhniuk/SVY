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

## `GET /api/status`

Also pushed once per second as an `EVT_STATUS` frame while a USB host is attached.

```json
{
  "fw": "0.1.0", "uptime_ms": 123456, "heap_free": 81234, "psram_free": 7012345,
  "gps": { "status": "fix", "lat": 50.4501233, "lon": 30.5234567, "alt_m": 179.0,
           "sats": 11, "hdop": 0.8, "speed_kmh": 41.5, "course_deg": 84.4,
           "utc": "2026-12-16T10:12:33Z", "time_valid": true,
           "sentences": 1234, "errors": 0 },
  "scan": { "run": true, "mode": "passive", "channel": 6, "sweeps": 42,
            "obs": 1890, "last_sweep_ms": 1980, "errors": 0 },
  "survey": { "aps": 312, "seq": 5521, "capacity": 8192, "full": false },
  "rec": { "state": "recording", "session": 7, "records": 2300, "bytes": 185280,
           "chunks": 46, "kid": "a1b2c3d4e5f60718" },
  "storage": { "total": 10354688, "used": 2097152 },
  "link": { "usb": true, "rx_frames": 812, "rx_errors": 0 },
  "ble": { "on": true, "connected": false }
}
```

- `gps.status`: `not_present` | `no_fix` | `fix` | `stale`. Outside `fix`, the position is the last known one,
  and the UI greys it out.
- `rec.state`: `off` | `recording` | `no_key` (no owner key, so nothing is
  written) | `no_time` (waiting for the first GPS time, max 60 s, then it records anyway) | `full` | `error`.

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

- `rssi`: the strongest RSSI seen. `best` is the position at that sighting.
- `est`: the RSSI-weighted centroid (weights `10^((rssi+100)/20)`), or `null`
  if no sighting had a fix.
- `auth`/`cipher`/`phy`: the numeric codes of `docs/session-format.md`.

## `GET /api/live/track`

`{"seq": 812, "pts": [[50.45, 30.52, 1765879953, 1], ...]}`. Each point is
`[lat, lon, unix_s, fix(0|1)]`. The ring keeps the last 3600 points (1 h).

## `GET /api/sessions`

```json
{ "sessions": [ { "id": 7, "bytes": 185392, "open": true } ] }
```

## `GET /api/config` / `POST /api/config`

| Field | Type | Default | Notes |
|---|---|---|---|
| `scan_mode` | `"passive"` / `"active"` | passive | active sends probe requests |
| `dwell_ms` | 50..1500 | 120 | per-channel listen time |
| `channels` | int[] subset of 1..13 | 1..13 | |
| `autostart` | bool | true | start scan + record at boot |
| `ble_passkey` | 6-digit int | Kconfig `SVY_BLE_DEFAULT_PASSKEY` | write-only |

## Status codes

`400 bad_request`, `404 not_found`, `409 busy` (deleting an open session, starting a recording after a failed seal self-test,
changing the key while closing), `413 too_large` (body > 1 KB), `500 internal`,
`503 unavailable` (storage not mounted).

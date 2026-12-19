# SVY: GPS + Wi-Fi survey payload

A small standalone payload for an FPV drone that maps the Wi-Fi access points it flies past. An ESP32-S3 listens on
2.4 GHz, tags every sighting with the GPS position, and seals the log so that only the owner can read it.

![A recorded flight in the web app: access points along the track, with playback](docs/images/session.png)

## Features

- **Passive by default.** It listens for beacons, never joins a network and never injects packets.
- **Positions interpolated between GPS fixes.** Channels are scanned one at a time, so each sighting gets its own time
  and place. One sweep of 13 channels takes about 1.6 s.
- **Sealed recordings.** Sessions are encrypted to the owner's public key (ECDH P-256, AES-256-GCM). The payload cannot
  read its own files, so a lost drone does not give away its recorded sessions.
- **Web app, no install.** Live map and table, session playback, decryption in the browser, and export to CSV, GeoJSON,
  KML and WiGLE.
- **Two links.** USB cable for everything; Bluetooth LE for status, control and live access points.
- **Standalone.** It has its own GPS and does not talk to the flight controller.

| Live view | Status |
|---|---|
| ![Live map and access point table](docs/images/live.png) | ![GPS and satellite status](docs/images/status.png) |

<img src="docs/images/phone.png" alt="Live map on a phone" width="260">

All screenshots show simulated data. Map data © OpenStreetMap contributors, tiles by OpenFreeMap.

## Try it without hardware

The web app has a demo mode with a simulated flight. You need Node.js 22.12 or newer and Yarn 1.

```sh
cd web
yarn install
yarn dev
```

Open <http://localhost:5173/?mock>. To open the two sample sessions, go to Settings, import
`Tests/vectors/v1_owner.svykey` with the passphrase `svy-test-passphrase`. That key is public test data: never use it
for real recordings.

## Hardware

| Part | Used here |
|---|---|
| Board | ESP32-S3-N16R8 (16 MB flash, 8 MB PSRAM) with a CH343 USB-UART port |
| GPS | HGLRC M100-5883, 115200 baud, 10 Hz, **5 V** supply |
| Wiring | GPS TX → GPIO16, GPS RX → GPIO15 |

Full pinout and power notes: [docs/pinout-esp32.md](docs/pinout-esp32.md).

## Build and flash

You need [ESP-IDF v6.0.2](https://docs.espressif.com/projects/esp-idf/en/v6.0.2/esp32s3/get-started/). In PowerShell,
with the path of your own ESP-IDF install and your board's port:

```powershell
. C:\esp\v6.0.2\esp-idf\export.ps1
idf.py -C firmware build
idf.py -C firmware -p COMx flash
```

After boot, the CH343 port carries a binary link, not text logs. See [firmware/README.md](firmware/README.md) for how to
read the logs.

## First use

Use Chrome or Edge on a PC, or Chrome on Android. The app needs HTTPS or `localhost`, and does not work on iPhone.

1. Run the web app (`yarn dev`), connect the payload's CH343 port and click **USB cable**.
2. In **Settings → Owner key**, click **Create key**. The private key stays with you: the browser downloads a
   passphrase-protected `.svykey` backup, and only the public key goes to the payload.
   **Keep the backup. Without it nobody can read the recordings.**
3. Recording now starts by itself at every power-up. Without a key, nothing is written.
4. After the flight, open **Sessions** over USB and click a session to decrypt and view it. Select several and press
   **Open together** to see them as one survey. **Download → Printable report** saves a page you can print to PDF.

**Bluetooth** is off at power-up, because it halves the scan speed. Press the BOOT button to turn it on (the LED blinks
magenta); it turns off on the next press, or after 3 minutes without a connection. The default pairing passkey is
`246810`: change it in Settings.

### Command line

`tools/svy.py` does the same on a PC. It needs Python 3.11 and `pip install cryptography pyserial`.

```sh
python tools/svy.py keygen --out owner.svykey
python tools/svy.py device --port COMx set-key owner.svykey
python tools/svy.py device --port COMx pull all
python tools/svy.py export 000007.svy --key owner.svykey --format kml --out flight.kml
```

`device --port COMx scan-test` measures how many access points are heard at each dwell time
([architecture.md](docs/architecture.md#channel-order)).

## Project status

Version 0.1.0, not flight-tested yet.

| Area | State |
|---|---|
| Firmware | Runs on the bench: scanning, USB link, logs and GPS input (69 sentences/s, 0 errors in 2 min of recording) |
| Pure-C modules, session format | Host-tested. The C, Python and browser code share the same test vectors |
| Web app | Tested against the demo mode; not yet confirmed with the real payload |
| Bluetooth access point feed | Not yet checked on hardware |
| NVS and flash encryption, Secure Boot | Documented only ([docs/crypto.md](docs/crypto.md)) |

Until those last protections are on, someone holding the payload can still read its settings and replace its firmware,
and a crash dump can contain the last few records unencrypted. The USB link has no password. The threat model is in
[docs/crypto.md](docs/crypto.md).

## Repository

| Folder | What |
|---|---|
| [`firmware/`](firmware/README.md) | ESP-IDF project in C, components `svy_*` |
| `web/` | Web app: React, TypeScript, Vite, MapLibre |
| `tools/` | `svy.py` (keys, decrypt, export, USB commands) and the host test script |
| `Tests/` | Host tests for the C modules, shared session-format vectors |
| `docs/` | [Architecture](docs/architecture.md), [session format](docs/session-format.md), [API](docs/api.md), [USB link](docs/link-protocol.md), [BLE](docs/ble-gatt.md), [crypto](docs/crypto.md), [code style](docs/code-style.md) |

Run the tests (the first needs gcc and Python with `cryptography`):

```powershell
.\tools\test-host.ps1
cd web; yarn verify
```

[CLAUDE.md](CLAUDE.md) holds the project brief and the rules for AI coding agents.

## Responsible use

Use it only where you may fly and where collecting Wi-Fi data is allowed. Network names and locations can count as
personal data. Active scanning, which sends probe requests, is an option and is off by default.

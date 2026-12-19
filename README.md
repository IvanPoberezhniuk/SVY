# SVY: GPS + Wi-Fi survey payload

A standalone payload for an FPV drone, built on an ESP32-S3-N16R8 with an HGLRC M100-5883 GPS. While the drone flies, it
passively scans 2.4 GHz Wi-Fi access points and tags every sighting with the
GPS position. Recorded sessions are **sealed to the owner's public key**, so
the payload cannot read its own logs. They are decrypted only on the phone or PC.
The radio scans all the time; there is no Wi-Fi access point. A PC or Android
phone connects to the hosted web app over the USB cable (full API) or over
Bluetooth LE (status, control and live APs).

The project brief and agent rules are in [CLAUDE.md](CLAUDE.md). Subsystem detail is in
`.claude/skills/*/SKILL.md`.

| Folder | What |
|---|---|
| `firmware/` | ESP-IDF v6.0.2 project (C), components `svy_*` ([firmware/README.md](firmware/README.md)) |
| `web/` | Web app: Vite + React + TypeScript, static site using Web Serial and Web Bluetooth |
| `tools/svy.py` | Owner key generation, decrypt, export (CSV, GeoJSON, KML, WiGLE), and `device` commands over USB |
| `Tests/esp32/` | gcc host tests for the pure-C modules |
| `Tests/vectors/` | Shared session-format vectors (C self-test, Python, JS) |
| `docs/` | Wire contracts (session format, API, USB link, BLE GATT), crypto, pinout, architecture |

## Quick start

```powershell
# Host tests (C + Python vectors)
.\tools\test-host.ps1

# Web app: tests, then build web/dist (host it over HTTPS, or run yarn dev for localhost)
cd web; yarn install; yarn verify; yarn build; cd ..

# Firmware
. C:\esp\v6.0.2\esp-idf\export.ps1
idf.py -C firmware build
idf.py -C firmware -p COMx flash monitor
```

First use:

1. Plug the payload's CH343 USB port into the PC (or an Android phone with
   USB OTG). Open the web app in Chrome or Edge (`yarn dev` →
   `http://localhost:5173`, or the HTTPS-hosted build) and click **USB cable**.
   Web Serial and Web Bluetooth need a secure context and do not work on iPhone.
2. Go to Settings, Owner key, Generate key. This creates the key in the browser,
   downloads a `.svykey` backup, and sends only the public key to the payload.
   Or `python tools/svy.py device --port COMx set-key owner.svykey`.
   Keep the backup: sessions cannot be read without it.
   Or use `python tools/svy.py keygen --out owner.svykey`, then import it in the UI.
3. Recording starts once a key is set (and autostart is on). With no key,
   nothing is written.
4. In Sessions (USB only), View decrypts in the browser. Export as CSV, GeoJSON, KML or WiGLE.
   On a PC: `python tools/svy.py export 000007.svy --key owner.svykey --format kml --out s7.kml`.

Bluetooth is **off** while the payload scans. Press the BOOT button on the
board to turn it on (the LED blinks magenta); it turns off on the next press
or after 3 minutes without a connection. Then in the web app click **Bluetooth** (Android Chrome or desktop
Chrome). It shows status and live APs and can start/stop scan and recording;
sessions, settings and the key need USB. nRF Connect also works. Pairing uses
the passkey (default `246810`, Kconfig `SVY_BLE_DEFAULT_PASSKEY`).

## Status (0.1.0)

| Area | State |
|---|---|
| GPS parser, interpolation, record codec, survey table, seal format, BLE status/AP records, JSON, USB frames | host-tested (`tools/test-host.ps1`) |
| Session reader (Python + browser) | tested against `Tests/vectors` |
| Firmware | builds without warnings and runs on the bench board: scanning, USB link (`svy.py device`) and log forwarding checked. GPS input checked while recording (69 sentences/s, 0 errors in 2 min), position accuracy not yet checked. BLE AP feed not yet checked |
| Web app | checked against the in-browser mock (`?mock` in `yarn dev`). Web Serial / Web Bluetooth not yet checked against the real payload |
| NVS encryption, flash encryption, Secure Boot | documented only (`docs/crypto.md`). They burn eFuses and are approval-gated |

Bench and flight validation procedures are in the `svy-project-plan` skill.

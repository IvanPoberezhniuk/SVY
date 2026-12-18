---
name: svy-hardware
description: TRIGGER when discussing the SVY payload's board (ESP32-S3-N16R8), GPIO allocation, GPS module wiring/power, power budget, BEC, antennas, mounting on the FPV drone, weight, or RF interference with the VTX/ELRS.
---

# SVY hardware

## Confirmed hardware (same as the UGV AUX node)

- **MCU board:** Sixspan ESP32-S3-N16R8. Dual-core Xtensa LX7 at 240 MHz, 16 MB
  flash, 8 MB octal PSRAM, 2.4 GHz Wi-Fi b/g/n + BLE 5 (no Classic BT, no
  5 GHz), USB-Serial-JTAG on GPIO19/20, CH343 USB-UART on GPIO43/44, WS2812
  RGB LED on GPIO48.
- **GPS:** HGLRC M100-5883 (u-blox M10 class), 115200 baud, 10 Hz. Factory
  output is NMEA **and** UBX interleaved (148 sentences/s measured, 65-90 % of
  the line). Since 2026-12-18 (user decision) the firmware sends a
  UBX-CFG-VALSET (RAM + BBR) over GPIO15: GGA/RMC/GSA 10 Hz, GSV 1 Hz, UBX off.
  Measured after: 69 sentences/s, no binary bytes (`svy_ubx.h`). Bench
  2026-11-21/22 on the UGV: it needs a **5 V** supply, and the UART is 3.3 V
  logic. The integrated QMC5883P compass is not used here.
- **Flash/PSRAM (2026-12-18):** flash runs QIO (Boya chip, bootloader default
  QE entry); code and rodata run from PSRAM (`SPIRAM_XIP_FROM_PSRAM`), so
  LittleFS writes no longer turn the cache off and stop every task.

## Pinout

The source of truth is `docs/pinout-esp32.md`, and the constants are in
`firmware/components/svy_board/include/svy_board.h`. GPS UART1 TX/RX = 15/16,
LED 48. UART0 (GPIO43/44, CH343) = USB host link at 921600 baud;
console on native USB-Serial-JTAG (GPIO19/20). BOOT button 0 = Bluetooth on/off (pairing window). GPIO26–37 are excluded (flash/PSRAM). Strapping pins
0/3/45/46 are not used as outputs.

## Power (estimate, not measured on this payload)

| Load | Typical | Peak |
|---|---|---|
| ESP32-S3, Wi-Fi RX/scan | 100–130 mA @ 3.3 V | 350 mA TX bursts |
| BLE advertising/connection | +5–15 mA | |
| GPS M100-5883 | ~35 mA @ 5 V | |

Supply 5 V from a BEC branch rated at ≥ 1 A. Measure with a USB power meter
in phase 7 and replace this estimate with measured values.

## Mounting and RF (recommendations)

- Mount the GPS on top with sky view, ≥ 5 cm from the VTX antenna, and away
  from the ESP32 antenna's near field.
- Keep the ESP32 PCB antenna clear of carbon fibre (it blocks 2.4 GHz). Mount it
  on the top plate edge or the rear arm with the antenna end exposed.
- 2.4 GHz ELRS and the scanner share the band. The scanner is receive-only in
  passive mode, but BLE advertising and connections transmit. Bluetooth is off
  by default and only on after a BOOT-button press, so in flight the payload
  is receive-only unless someone pressed it. A 900 MHz ELRS link has no overlap.
- Analog 5.8 GHz or digital VTX: no band overlap, but check desense on the
  bench (scan count with VTX on vs off).
- Conformal-coat or shrink-wrap the board against prop wash moisture. Fix the
  GPS cable with strain relief.

## Unresolved

The BEC/power source, external antenna option, final mount location, and
measured current draw. See `svy-project-plan`.

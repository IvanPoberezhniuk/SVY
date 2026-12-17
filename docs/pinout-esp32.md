# ESP32 pinout

Target: Sixspan ESP32-S3-N16R8, 16 MB flash and 8 MB octal PSRAM (same board
as the UGV AUX node, `F:\ugv\controller\docs\pinout-esp32.md`).

| Function | GPIO | Notes |
| --- | ---: | --- |
| GPS UART1 TX / RX | 15 / 16 | ESP TX→GPS RX, GPS TX→ESP RX, 115200 baud |
| Native USB D- / D+ | 19 / 20 | USB-Serial-JTAG: console (ESP-IDF logs) and flashing |
| ROM programming TX / RX | 43 / 44 | CH343 USB-UART (UART0): flashing, then the binary host link at 921600 baud (`docs/link-protocol.md`). No text console here |
| Onboard RGB LED (WS2812) | 48 | status LED |
| BOOT button | 0 | Press: Bluetooth on/off (pairing window). Held at reset: download mode |

GPIO0, GPIO3, GPIO45 and GPIO46 are strapping pins. GPIO0 is read after boot
only as the BOOT button (input, pull-up). GPIO26–GPIO37 are excluded (flash/PSRAM routing).

The HGLRC M100-5883 compass (I2C) is not used in this project.

## Power

- GPS module: **5 V** supply (bench fact from the UGV, 2026-11-22: the module
  would not start reliably from 3.3 V). Its UART is 3.3 V logic.
- ESP32-S3 board: 5 V into the board's regulator from the drone's 5 V BEC.
  Budget: Wi-Fi scan peaks ≈ 350 mA at 3.3 V, plus GPS ≈ 40 mA at 5 V.
  A ≥ 1 A BEC branch is enough. This is an estimate, not yet measured on this
  payload.

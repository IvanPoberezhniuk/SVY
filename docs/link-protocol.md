# USB link protocol (CH343 port)

The payload has no network of its own. A PC (Chrome/Edge Web Serial, or
`tools/svy.py`) talks to it over the board's CH343 USB-UART (the port also
used for flashing) with framed request/response messages. The requests are the
REST API of [api.md](api.md); only the transport is defined here.

## Physical

| Item | Value |
|---|---|
| Port | UART0, GPIO43 TX / GPIO44 RX, behind the CH343 USB-UART (`COMx`, `/dev/ttyACM*`) |
| Baud | 921600, 8N1, no flow control (`CONFIG_SVY_LINK_BAUD`) |
| Console | **not** on this port. ESP-IDF logs go to the native USB-Serial-JTAG port (GPIO19/20) and are also forwarded as `LOG` frames while a host is attached |
| Reset lines | after opening the port the host must set **DTR and RTS both deasserted** (`false`). The CH343 auto-reset circuit can otherwise hold EN low or select download mode |

At reset the ROM bootloader prints text at 115200 baud on this port. A host
sees garbage there; the framing below ignores it.

## Framing

Every frame on the wire is COBS-encoded and ends with one `0x00` byte. A host
or device that has lost sync discards bytes up to the next `0x00`.

Decoded frame (little-endian):

| Offset | Size | Field |
|---:|---:|---|
| 0 | 1 | `type` |
| 1 | 2 | `id`: request id chosen by the host, echoed in the response; 0 for events |
| 3 | n | `payload`, 0..4096 bytes |
| 3+n | 2 | CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, xorout 0) over bytes 0..3+n-1 |

A frame with a bad CRC, a COBS error, fewer than 5 decoded bytes, or a payload over
4096 bytes is dropped and counted. No NAK is sent; the host times out.

Test vector (also in `Tests/esp32/test_frame.c`, `Tests/test_svy_tool.py`,
`web/test/link.test.ts`): type `0x01`, id `0x0001`, payload `GET /ping\n`:

```text
decoded: 01 01 00 47 45 54 20 2f 70 69 6e 67 0a a5 76
wire:    03 01 01 0d 47 45 54 20 2f 70 69 6e 67 0a a5 76 00
```

## Frame types

| Type | Name | Direction | Payload |
|---:|---|---|---|
| 0x01 | `REQ` | host → device | `"<METHOD> <PATH>\n"` then the optional JSON body (UTF-8, ≤ 1024 bytes) |
| 0x02 | `RESP_HEAD` | device → host | u16 HTTP-style status, u8 kind (0 = JSON, 1 = binary), u32 total length (`0xFFFFFFFF` = not known in advance) |
| 0x03 | `RESP_DATA` | device → host | the next 1..4096 bytes of the response body |
| 0x04 | `RESP_END` | device → host | empty: the response is complete |
| 0x10 | `EVT_STATUS` | device → host | the `GET /api/status` JSON, once per second while attached |
| 0x11 | `EVT_LOG` | device → host | one log line, UTF-8, no trailing newline |

A response is always `RESP_HEAD`, zero or more `RESP_DATA`, then `RESP_END`, all
with the request's `id`. Event frames may be interleaved between them.

## Session rules

- **Attached:** the device treats a host as attached for 5 s after any valid
  frame from it. While attached it sends `EVT_STATUS` (1 Hz) and `EVT_LOG`.
  When not attached it sends nothing. Hosts send `GET /ping` every 2 s to stay
  attached.
- **One request at a time.** The host waits for `RESP_END` (or a timeout:
  5 s, or 30 s plus 1 s per 64 KB for a session download) before sending the next `REQ`.
  A `REQ` that arrives while one is being answered is dropped.
- **No abort.** The device always finishes a response. A host that cancels a
  download discards the rest up to `RESP_END`, then sends its next `REQ`.
- Logs are lossy: lines that don't fit the 4 KB log buffer are dropped.

## Throughput

921600 baud with 10 bits per byte = 92 160 B/s raw. COBS adds ≤ 0.4 % and each
4096-byte frame carries 6 bytes of header and CRC, so ≈ 91 KB/s of session data:
a 1 MB session takes ≈ 11.5 s. To be measured on the bench (see
`svy-project-plan` test methodology).

## Failure behaviour

| Case | Behaviour |
|---|---|
| Host unplugged mid-response | device finishes writing into the UART buffer and drops it; nothing else changes |
| Garbage or a partial frame | dropped at the next `0x00`; `link.rx_errors` in the status counts it |
| Request while busy | dropped; host times out and retries |
| Device reset (power, EN button) | host sees ROM text then silence; it reconnects on the next `EVT_STATUS` |
| Logs faster than 92 KB/s | log lines are dropped, never the responses |

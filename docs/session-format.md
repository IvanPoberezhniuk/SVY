# Session file format (`.svy`, version 1)

This is the wire contract between the firmware writer and the two readers.
Change it only together with:

- firmware: `components/svy_record` (record codec), `components/svy_seal`
  (`svy_seal_format.c` framing, `svy_seal_psa.c` crypto);
- PC: `tools/svy.py`;
- browser: `web/src/core/crypto/session.ts`, `web/src/core/crypto/record.ts`;
- vectors: regenerate `Tests/vectors/` with `python tools/svy.py make-vectors`
  and make all three readers pass.

All integers are **little-endian**. No struct is written raw: every field is
serialized explicitly.

## File layout

```text
+-----------------------------+
| header (112 bytes)          |   plaintext, authenticated as AAD of every chunk
+-----------------------------+
| chunk 0                     |   u32 frame | ciphertext | 16-byte GCM tag
| chunk 1                     |
| ...                         |
| chunk N (FINAL flag)        |   written on a clean close only
+-----------------------------+
```

## Header (112 bytes)

| Offset | Size | Field | Notes |
|---:|---:|---|---|
| 0 | 4 | magic | ASCII `SVY1` |
| 4 | 2 | version | `1` |
| 6 | 2 | header_len | `112` |
| 8 | 4 | session_id | monotonically increasing per device (NVS counter) |
| 12 | 4 | created_unix | UTC seconds from GPS, `0` if no GPS time yet |
| 16 | 65 | eph_pub | ephemeral P-256 public key, SEC1 uncompressed (`0x04‖X‖Y`) |
| 81 | 16 | salt | random, HKDF salt |
| 97 | 8 | key_id | first 8 bytes of SHA-256(owner public key, 65 bytes SEC1) |
| 105 | 1 | record_size | `80` |
| 106 | 6 | reserved | zero |

## Key derivation

```text
Z        = ECDH(eph_priv, owner_pub)           x-coordinate, 32 bytes
info     = "SVY1 session" (12 ASCII bytes) ‖ eph_pub (65) ‖ owner_pub (65)
key      = HKDF-SHA256(salt = header.salt, ikm = Z, info = info, L = 32)
```

The firmware erases `eph_priv` right after the agreement. Only the owner's
private key can recompute `Z`. `key` lives in RAM until the session closes.

## Chunks

```text
frame    u32 = plaintext_len (bits 0..23) | flags (bits 24..31)
               flag bit 24 = FINAL (clean close)
ct‖tag   = AES-256-GCM(key, nonce_i, aad_i, plaintext)
nonce_i  = 00 00 00 00 ‖ u64 LE i            (12 bytes, i = chunk index from 0)
aad_i    = header (112 bytes) ‖ u32 LE i ‖ u32 LE frame
```

- `plaintext_len` is a multiple of `record_size`, at most 4080 bytes
  (51 records). A FINAL chunk may have length 0.
- A unique key per session makes the counter nonce safe. The index in the
  nonce and the AAD stops chunk reordering, dropping from the middle, or
  splicing chunks between files.
- The writer flushes a chunk when it is full or every 5 s
  (`SVY_RECORDER_FLUSH_MS`), then `fsync`s. A power cut loses at most the
  records of the open chunk.

### Reader rules

| Condition | Meaning | Reader behavior |
|---|---|---|
| bad magic/version/header_len | not a session | reject file |
| key_id does not match the key | wrong key | reject with "wrong key" |
| fewer than 4+16 bytes left, or frame longer than the rest | torn write at power cut | stop, keep earlier chunks, report `truncated` |
| tag check fails | corruption or tampering | stop, keep earlier chunks, report `auth_failed` at chunk i |
| `plaintext_len` > 4080 or not a multiple of 80 | malformed | stop, report `malformed` |
| EOF after a chunk without FINAL | device lost power or is still recording | keep all, report `open` |
| FINAL chunk | clean close | done; data after FINAL is ignored and reported |

## Record (80 bytes)

One record is either a Wi-Fi sighting (OBS), a 1 Hz GPS track point
(TRACK), or a user mark (MARK). All three use the same layout. Fields that
don't apply are zero.

| Offset | Size | Type | Field | Notes |
|---:|---:|---|---|---|
| 0 | 1 | u8 | type | 1 OBS, 2 TRACK, 3 MARK |
| 1 | 1 | u8 | flags | b0 POS_VALID, b1 POS_INTERP, b2 HIDDEN_SSID, b3 TIME_VALID, b4 ACTIVE_SCAN |
| 2 | 1 | u8 | channel | OBS: primary channel 1..14 |
| 3 | 1 | i8 | rssi | OBS: dBm |
| 4 | 4 | u32 | unix_s | UTC seconds (valid if TIME_VALID) |
| 8 | 2 | u16 | ms | 0..999 |
| 10 | 1 | u8 | auth | `svy_auth_t`, see below |
| 11 | 1 | u8 | cipher | low nibble pairwise, high nibble group, `svy_cipher_t` |
| 12 | 1 | u8 | phy | b0 11b, b1 11g, b2 11n, b3 LR, b4 11ax, b5 WPS, b6 11a, b7 11ac |
| 13 | 1 | u8 | sats | satellites in use |
| 14 | 1 | u8 | ssid_len | 0..32 |
| 15 | 1 | u8 | second | 0 none, 1 HT40 above, 2 HT40 below |
| 16 | 4 | i32 | lat_e7 | degrees × 1e7, + north |
| 20 | 4 | i32 | lon_e7 | degrees × 1e7, + east |
| 24 | 4 | i32 | alt_dm | metres MSL × 10 |
| 28 | 2 | u16 | hdop_centi | HDOP × 100, 0xFFFF unknown |
| 30 | 2 | u16 | speed_dkmh | km/h × 10 |
| 32 | 6 | u8[6] | bssid | OBS |
| 38 | 2 | u16 | course_cdeg | degrees × 100 |
| 40 | 32 | u8[32] | ssid | raw bytes, zero-padded; may be non-UTF-8 |
| 72 | 4 | u32 | uptime_ms | device monotonic ms (wraps after 49.7 days) |
| 76 | 4 | u32 | seq | record index in the session, from 0 |

`POS_VALID` means the GPS had a fix at the sample time. `POS_INTERP` means
the position was interpolated between two fixes (normal for OBS). Without
`POS_VALID` the position fields hold the last known position, or zero.

### `svy_auth_t`

| Value | Meaning | Value | Meaning |
|---:|---|---:|---|
| 0 | OPEN | 7 | WPA2/WPA3-PSK |
| 1 | WEP | 8 | WAPI-PSK |
| 2 | WPA-PSK | 9 | OWE |
| 3 | WPA2-PSK | 10 | WPA3-Enterprise |
| 4 | WPA/WPA2-PSK | 11 | WPA2/WPA3-Enterprise |
| 5 | WPA2-Enterprise | 12 | WPA-Enterprise |
| 6 | WPA3-PSK | 13 | DPP |
| 255 | other/unknown | | |

### `svy_cipher_t` (4 bits)

0 none, 1 WEP40, 2 WEP104, 3 TKIP, 4 CCMP, 5 TKIP+CCMP, 6 AES-CMAC128,
7 SMS4, 8 GCMP, 9 GCMP256, 10 AES-GMAC128, 11 AES-GMAC256, 15 unknown.

## Size budget

The `storage` partition is 0x9E0000 B ≈ 10.1 MB. With 51 records per chunk,
each record costs 80 + (4 + 16)/51 ≈ 80.4 B, so the partition holds about
125 000 records. A busy urban flight sees about 60 sightings per sweep and
one sweep every ~2 s (≈ 30 rec/s ≈ 2.4 KB/s), so the partition lasts about
70 minutes. The web UI shows usage, and the recorder closes the session and
stops at 98 % full.

# Crypto, keys and threat model

## Threat model

| Threat | Covered by |
|---|---|
| Drone lost or captured; someone dumps the flash chip | Sessions sealed to the owner's public key. The device never had the private key. |
| Captured device powered up; attacker plugs into USB or pairs over BLE | USB needs physical access; BLE needs the passkey and a bond. Even then only the **live** session (RAM) and ciphertext files are reachable, never past plaintext. |
| Attacker reads NVS (BLE passkey and bonds, owner pubkey) | NVS encryption with an HMAC-derived key (phase 6). |
| Attacker reflashes firmware that exfiltrates the next flights | Secure Boot v2 + flash encryption (phase 6, release mode approval-gated). |
| Attacker swaps the owner public key on a captured device | Only affects data recorded after the swap. Old data stays sealed to the real owner. The web UI shows the key id so the owner notices. |
| Tampering with a downloaded `.svy` | AES-GCM tag + header-as-AAD + chunk index in nonce/AAD. |
| Phone with the private key is lost | Private key in the browser is encrypted with a passphrase (scrypt). Keep the backup file offline. |

Not covered: an attacker who controls the device **during** a flight can read
the live session from RAM (the device must hold the session key to write).
Radio emissions of the payload itself (BLE advertising) can reveal that a
payload is present. The payload has no Wi-Fi access point, and the default
passive scan sends no probe requests.

The USB link (`docs/link-protocol.md`) is not authenticated: anyone with the
cable can read status, download ciphertext, change config, delete sessions or
replace the owner public key. Physical access is the boundary.

## Algorithms

- ECDH on NIST P-256 (secp256r1). P-256 rather than X25519 because the ESP32-S3
  has hardware ECC acceleration for it, and all three stacks implement it.
- HKDF-SHA256, AES-256-GCM. Framing: `docs/session-format.md`.
- Firmware: PSA Crypto API (mbedTLS 4 / TF-PSA-Crypto in ESP-IDF v6).
- Browser: `@noble/curves`, `@noble/hashes`, `@noble/ciphers`. The web app is
  now hosted over HTTPS (a secure context), so WebCrypto would work, but noble
  is kept: it is already tested against `Tests/vectors` and scrypt is not in
  WebCrypto anyway.
- PC: Python `cryptography`.

## Owner key lifecycle

1. **Generate** off-device: in the web UI (*Settings → Owner key*) or with
   `python tools/svy.py keygen --out owner.svykey`.
2. **Back up** the key file (passphrase-protected, format below). Without it,
   recorded sessions cannot be read by anyone.
3. **Provision** only the public key: the web UI (over the USB link) or
   `python tools/svy.py device --port COMx set-key owner.svykey` sends it to
   `POST /api/key`. BLE cannot set the key.
   The device stores it in NVS (`svy/owner_pub`) and shows its `key_id`.
4. **Rotate**: provision a new public key. The open session closes; the next
   one is sealed to the new key. Old files still need the old private key.

### Key file (`.svykey`, JSON)

```json
{
  "svy": "key", "v": 1,
  "kid": "<16 hex chars: SHA-256(pub)[0..8]>",
  "pub": "<base64, 65 bytes SEC1 uncompressed>",
  "kdf": { "name": "scrypt", "N": 32768, "r": 8, "p": 1, "salt": "<base64, 16 bytes>" },
  "nonce": "<base64, 12 bytes>",
  "ct": "<base64, AES-256-GCM(scrypt(passphrase), nonce, aad='SVY1 key', priv32) = 48 bytes>"
}
```

`priv32` is the raw 32-byte big-endian P-256 scalar. N = 2^15 keeps unlock
time near one second on a phone in pure JS.

## Device-side protections (phase 6)

Do these in order. **Every eFuse step is irreversible; get explicit approval
from the owner first, for each board.**

1. **NVS encryption, HMAC scheme** (`CONFIG_NVS_SEC_KEY_PROTECT_USING_HMAC`):
   the NVS key is derived from an HMAC key in an eFuse block. No `nvs_keys`
   partition is needed. Burns one eFuse key block.
2. **Flash encryption, development mode**: still re-flashable over serial with
   `idf.py encrypted-flash`. The app partitions, NVS and `phy_init` are
   encrypted. The `storage` (LittleFS) partition is **not** flagged
   `encrypted`: its contents are already sealed, and LittleFS's small writes
   do not fit the 16-byte flash-encryption alignment well.
3. **Secure Boot v2** (RSA-3072 or ECDSA-P256 signing key kept off-device).
4. **Release mode**: disables plaintext serial flashing for good. Last step.

### Prepared build for steps 1 and 2 (2026-12-19)

`tools/build-secure.ps1` compiles NVS encryption and development-mode flash
encryption into `firmware/build-secure/` (options: `firmware/sdkconfig.secure`,
layout: `firmware/partitions-secure.csv`). It only compiles, and fails if Secure Boot,
release mode or a disabled USB download mode got in. **Not flashed or tested on
any board yet.** The user decided to leave Secure Boot out: nothing to lose or
forget may stop the board from being updated.

What its first boot changes for good: an HMAC key in KEY5, a flash encryption
key in the first free key block, one `SPI_BOOT_CRYPT_CNT` bit, JTAG off. There is no
password; the chip makes both keys and never shows them.

What it does not stop: in development mode, someone with the board can still
flash their own firmware, and that firmware can read the settings. It protects
against reading a copied flash chip.

Before flashing (spare board first; approval needed for each board):

1. Download every session and back up the `.svykey`.
2. Save `espefuse.py summary` and check that KEY5 and at least one other key block are free.
3. Erase the `nvs` partition: the old plaintext settings cannot be read as
   encrypted ones. The owner key, settings and Bluetooth pairings must be set again.
   Sessions in `storage` stay, and the session counter continues above them.
4. Keep the power on during the first boot: the bootloader encrypts the flash
   in place, which can take about a minute.

Afterwards the board takes only encrypted images (`idf.py encrypted-flash` with the same
`-B` folder). A normal `idf.py flash` leaves it unable to boot until it is
flashed correctly again.

Check the result with `espefuse.py summary`, and check that `esptool.py read_flash` of the
app region shows no recognizable strings.

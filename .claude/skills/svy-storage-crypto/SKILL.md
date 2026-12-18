---
name: svy-storage-crypto
description: TRIGGER when working on SVY recording, the .svy session file format, svy_seal (ECDH-P256/HKDF/AES-GCM via PSA), owner key provisioning/rotation, tools/svy.py, the web decrypt code, Tests/vectors, LittleFS storage, NVS encryption, flash encryption, Secure Boot, or anything involving eFuses.
---

# SVY storage and crypto

The contracts are `docs/session-format.md` and `docs/crypto.md`. Read them before
changing anything here.

## Invariants (never break)

1. Plaintext observations never reach flash. No owner key → `rec.state = no_key`, no file.
2. The device has only the owner's **public** key (NVS `svy/owner_pub`, 65 B SEC1).
3. The ephemeral private key is destroyed right after ECDH. The session AES key stays in RAM only
   and is zeroed on close/error (`svy_secure_zero`, `psa_destroy_key`).
4. The C framing, `tools/svy.py`, and `web/src/core/crypto/` change together. Regenerate
   `Tests/vectors/` with `python tools/svy.py make-vectors` and keep all
   three readers green.
5. **Never run eFuse burn, flash-encryption release, or Secure Boot enable
   commands without explicit user approval in the current conversation.**
   `.claude/settings.json` denies `espefuse*burn*`.

## Current design

| Piece | File | Pure? |
|---|---|---|
| LE helpers | `svy_record/include/svy_le.h` | yes |
| Record codec | `svy_record/svy_record.c` | yes |
| Header/nonce/AAD/frame codec, key id | `svy_seal/svy_seal_format.c` | yes (SHA-256 passed in by the caller) |
| ECDH/HKDF/GCM via PSA | `svy_seal/svy_seal_psa.c` | ESP |
| Session files on LittleFS (`/svy/NNNNNN.svy`), list/delete/fsync, cached usage | `svy_seal/svy_store.c` | ESP |
| Format guard (LittleFS magic), session file names | `svy_seal/svy_store_probe.c` | yes |
| Recorder state machine (open/flush/close/fail/retry) | `svy_app/svy_recorder.c` (ops injected by `svy_app.c`, run by the `svy_writer` task) | yes |

- Chunk = up to 51 records (4080 B), flushed when full or every 5 s, then `fsync`.
- `session_id` comes from the NVS counter `svy/next_sess`, incremented before
  opening, so a power cut never reuses an id. At boot the counter is raised
  above the highest id on storage (`svy_config_ensure_session_floor`), so an
  erased NVS (incompatible layout, enabling NVS encryption) cannot collide.
- Core dump to flash (decided 2026-12-18, user, knowing the trade-off): the
  `coredump` partition (64 KB at 0x610000, taken from the end of `ota_1`)
  gets task stacks only (`CONFIG_ESP_COREDUMP_CAPTURE_DRAM` must stay off, so
  the recorder's static plaintext buffer and the survey table are never
  dumped). Stacks can still hold the last records in plaintext: a documented
  exception to rule 1 until phase 6 encrypts the partition. Erase it after
  reading (`DELETE /api/coredump`).
- PSA calls: `psa_generate_key` (ECC_KEY_PAIR(SECP_R1), 256, usage DERIVE,
  alg ECDH) → `psa_export_public_key` → `psa_raw_key_agreement(PSA_ALG_ECDH)` →
  `psa_destroy_key(eph)` → `psa_key_derivation_*` with `PSA_ALG_HKDF(SHA_256)`
  (inputs SALT, SECRET, INFO) → `psa_import_key` (AES-256, usage ENCRYPT, alg
  GCM) → `psa_aead_encrypt` per chunk.
- On-device self-test: Kconfig `SVY_SEAL_SELFTEST` encrypts with the fixed
  vector key at boot and compares with `Tests/vectors/v1_expected_chunk0.hex`.

## LittleFS

`joltwallet/littlefs` managed component, partition `storage` (0x9E0000). It survives
power loss (copy-on-write metadata). Not flash-encrypted (see `docs/crypto.md`).
Recording stops at 98 % used.

## Phase 6 order (approval-gated)

NVS encryption (HMAC) → flash encryption (development) → Secure Boot v2 → release.
Before each step, list the exact eFuses that will be burned and what becomes
impossible afterwards, then wait for approval.

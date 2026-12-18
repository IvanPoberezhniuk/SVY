#ifndef SVY_STORE_PROBE_H
#define SVY_STORE_PROBE_H

/* Pure helpers for svy_store (no ESP-IDF headers; host-tested in
 * Tests/esp32/test_store_probe.c). */

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* LittleFS v2 stores the magic "littlefs" at offset 8 of each superblock
 * block (blocks 0 and 1, SPEC.md). */
#define SVY_LFS_MAGIC_OFFSET 8u
#define SVY_LFS_MAGIC_LEN 8u
#define SVY_LFS_PROBE_LEN (SVY_LFS_MAGIC_OFFSET + SVY_LFS_MAGIC_LEN)

/* True when either superblock head carries the LittleFS magic: the
 * partition holds a LittleFS (maybe damaged) that must not be formatted
 * automatically. Each buffer holds the first SVY_LFS_PROBE_LEN bytes of
 * block 0 and block 1. */
bool svy_store_has_lfs_magic(const uint8_t block0[SVY_LFS_PROBE_LEN],
                             const uint8_t block1[SVY_LFS_PROBE_LEN]);

/* Parses a session file name "NNNNNN.svy" (decimal digits only, then
 * ".svy"). Returns false for anything else. */
bool svy_store_parse_name(const char *name, uint32_t *id);

#endif /* SVY_STORE_PROBE_H */

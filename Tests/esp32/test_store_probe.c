/* Host tests for svy_store_probe.c (format guard, session file names). */
#include "svy_store_probe.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void fill(uint8_t *b, uint8_t v, const char *magic)
{
    memset(b, v, SVY_LFS_PROBE_LEN);
    if (magic != NULL) {
        memcpy(b + SVY_LFS_MAGIC_OFFSET, magic, SVY_LFS_MAGIC_LEN);
    }
}

int main(void)
{
    uint8_t b0[SVY_LFS_PROBE_LEN];
    uint8_t b1[SVY_LFS_PROBE_LEN];

    fill(b0, 0xFF, NULL);                   /* erased flash: may format */
    fill(b1, 0xFF, NULL);
    assert(!svy_store_has_lfs_magic(b0, b1));

    fill(b0, 0x12, NULL);                   /* foreign data: may format */
    fill(b1, 0x34, NULL);
    assert(!svy_store_has_lfs_magic(b0, b1));

    fill(b0, 0x00, "littlefs");             /* LittleFS in block 0 only */
    fill(b1, 0xFF, NULL);
    assert(svy_store_has_lfs_magic(b0, b1));

    fill(b0, 0xFF, NULL);                   /* block 0 torn, block 1 intact */
    fill(b1, 0x00, "littlefs");
    assert(svy_store_has_lfs_magic(b0, b1));

    fill(b0, 0x00, "littlefz");
    fill(b1, 0x00, "LITTLEFS");
    assert(!svy_store_has_lfs_magic(b0, b1));

    uint32_t id = 0u;
    assert(svy_store_parse_name("000042.svy", &id) && id == 42u);
    assert(svy_store_parse_name("1.svy", &id) && id == 1u);
    assert(svy_store_parse_name("4294967295.svy", &id) && id == 4294967295u);
    assert(!svy_store_parse_name("4294967296.svy", &id));
    assert(!svy_store_parse_name(".svy", &id));
    assert(!svy_store_parse_name("12.svyx", &id));
    assert(!svy_store_parse_name("12.txt", &id));
    assert(!svy_store_parse_name("-1.svy", &id));
    assert(!svy_store_parse_name("a12.svy", &id));
    assert(!svy_store_parse_name("", &id));

    puts("test_store_probe: OK");
    return 0;
}

#include "svy_store_probe.h"

#include <string.h>

static const char LFS_MAGIC[SVY_LFS_MAGIC_LEN] = {'l', 'i', 't', 't', 'l', 'e', 'f', 's'};

bool svy_store_has_lfs_magic(const uint8_t block0[SVY_LFS_PROBE_LEN],
                             const uint8_t block1[SVY_LFS_PROBE_LEN])
{
    return memcmp(block0 + SVY_LFS_MAGIC_OFFSET, LFS_MAGIC, SVY_LFS_MAGIC_LEN) == 0 ||
           memcmp(block1 + SVY_LFS_MAGIC_OFFSET, LFS_MAGIC, SVY_LFS_MAGIC_LEN) == 0;
}

bool svy_store_parse_name(const char *name, uint32_t *id)
{
    uint64_t v = 0u;
    size_t digits = 0u;
    const char *p = name;
    for (; *p >= '0' && *p <= '9'; ++p) {
        v = v * 10u + (uint64_t)(*p - '0');
        if (v > UINT32_MAX) {
            return false;
        }
        digits++;
    }
    if (digits == 0u || strcmp(p, ".svy") != 0) {
        return false;
    }
    *id = (uint32_t)v;
    return true;
}

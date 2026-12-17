#ifndef SVY_LE_H
#define SVY_LE_H

/* Little-endian byte helpers for every serialized format in the project
 * (docs/session-format.md, docs/ble-gatt.md). Never write a struct raw. */

#include <stddef.h>
#include <stdint.h>

static inline void svy_le_put_u16(uint8_t *p, uint16_t v)
{
    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
}

static inline void svy_le_put_u32(uint8_t *p, uint32_t v)
{
    p[0] = (uint8_t)v;
    p[1] = (uint8_t)(v >> 8);
    p[2] = (uint8_t)(v >> 16);
    p[3] = (uint8_t)(v >> 24);
}

static inline void svy_le_put_u64(uint8_t *p, uint64_t v)
{
    svy_le_put_u32(p, (uint32_t)v);
    svy_le_put_u32(p + 4, (uint32_t)(v >> 32));
}

static inline uint16_t svy_le_get_u16(const uint8_t *p)
{
    return (uint16_t)(p[0] | (p[1] << 8));
}

static inline uint32_t svy_le_get_u32(const uint8_t *p)
{
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

/* Zeroing that the compiler may not drop (for keys and secrets). */
static inline void svy_secure_zero(void *buf, size_t len)
{
    volatile uint8_t *p = (volatile uint8_t *)buf;
    while (len-- > 0u) {
        *p++ = 0u;
    }
}

#endif /* SVY_LE_H */

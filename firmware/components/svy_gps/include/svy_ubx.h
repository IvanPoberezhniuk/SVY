#ifndef SVY_UBX_H
#define SVY_UBX_H

/* UBX-CFG-VALSET frames that set the M100-5883 (u-blox M10) output. Pure C,
 * host-tested in Tests/esp32/test_ubx.c.
 *
 * Why (decided 2026-12-18, user): the factory output (NMEA + UBX at 10 Hz,
 * 148 sentences/s measured) filled 65-90 % of the 115200-baud line, so any
 * stall of the GPS reader overflowed the UART. The payload now asks for:
 *   GGA, RMC, GSA every epoch (10 Hz), GSV every 10th epoch (1 Hz),
 *   GLL/VTG/GNS/GST/GRS/ZDA off, UBX output off, measurement rate 100 ms.
 * About 4-5 KB/s (~40 % of the line) with four constellations.
 *
 * Layers RAM + BBR: the M10 has no flash; BBR keeps the setting across a
 * warm restart while the module's backup supply holds. The firmware resends
 * the frame on every boot and whenever the module looks unconfigured
 * (svy_gps_uart.c), so a power cycle needs nothing from the user.
 *
 * Failure behaviour: a module that is not a u-blox M10 ignores the frame
 * (invalid UBX class or keys -> NAK or silence); the parser keeps working on
 * whatever NMEA it sends. No ACK is expected: UBX output is switched off in
 * the same message. */

#include <stddef.h>
#include <stdint.h>

#define SVY_UBX_SYNC1          0xB5u
#define SVY_UBX_SYNC2          0x62u
#define SVY_UBX_CLASS_CFG      0x06u
#define SVY_UBX_ID_VALSET      0x8Au
#define SVY_UBX_LAYER_RAM      0x01u
#define SVY_UBX_LAYER_BBR      0x02u

/* Configuration keys (u-blox M10 SPG 5.10 interface description). The size
 * of the value is bits 28..30 of the key: 1 = 1 bit (sent as 1 byte),
 * 2 = 1 byte, 3 = 2 bytes, 4 = 4 bytes, 5 = 8 bytes. */
#define SVY_UBX_KEY_RATE_MEAS            0x30210001u   /* U2, ms */
#define SVY_UBX_KEY_UART1OUTPROT_UBX     0x10740001u   /* L */
#define SVY_UBX_KEY_UART1OUTPROT_NMEA    0x10740002u   /* L */
#define SVY_UBX_KEY_MSGOUT_GGA_UART1     0x209100bbu   /* U1, per epoch */
#define SVY_UBX_KEY_MSGOUT_RMC_UART1     0x209100acu
#define SVY_UBX_KEY_MSGOUT_GSA_UART1     0x209100c0u
#define SVY_UBX_KEY_MSGOUT_GSV_UART1     0x209100c5u
#define SVY_UBX_KEY_MSGOUT_GLL_UART1     0x209100cau
#define SVY_UBX_KEY_MSGOUT_VTG_UART1     0x209100b1u
#define SVY_UBX_KEY_MSGOUT_GNS_UART1     0x209100b6u
#define SVY_UBX_KEY_MSGOUT_GST_UART1     0x209100d4u
#define SVY_UBX_KEY_MSGOUT_GRS_UART1     0x209100cfu
#define SVY_UBX_KEY_MSGOUT_ZDA_UART1     0x209100d9u

typedef struct {
    uint32_t key;
    uint32_t value;
} svy_ubx_kv_t;

/* Largest frame svy_ubx_gps_config() builds: 8 framing + 4 header + 13 keys. */
#define SVY_UBX_CONFIG_FRAME_MAX 96u

/* Value size in bytes for a key (0 = unsupported size class). */
size_t svy_ubx_value_size(uint32_t key);

/* Builds a CFG-VALSET frame (sync, class, id, length, payload, checksum).
 * Returns the frame length, or 0 if `cap` is too small or a key has an
 * unsupported size. */
size_t svy_ubx_valset(uint8_t layers, const svy_ubx_kv_t *kv, size_t count, uint8_t *out, size_t cap);

/* The payload's GPS output settings (see the header comment) as one frame. */
size_t svy_ubx_gps_config(uint8_t *out, size_t cap);

#endif /* SVY_UBX_H */

#ifndef SVY_FRAME_H
#define SVY_FRAME_H

/* USB link framing (docs/link-protocol.md): COBS + 0x00 delimiter, decoded
 * frame = type u8 | id u16 LE | payload | CRC-16/CCITT-FALSE u16 LE.
 * Pure C, host-tested in Tests/esp32/test_frame.c. */

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define SVY_FRAME_PAYLOAD_MAX 4096u
#define SVY_FRAME_OVERHEAD    5u      /* type + id + crc */
#define SVY_FRAME_DECODED_MAX (SVY_FRAME_PAYLOAD_MAX + SVY_FRAME_OVERHEAD)
/* COBS adds one byte per 254 plus one, then the 0x00 delimiter. */
#define SVY_FRAME_WIRE_MAX    (SVY_FRAME_DECODED_MAX + SVY_FRAME_DECODED_MAX / 254u + 2u)

typedef enum {
    SVY_FRAME_REQ = 0x01,
    SVY_FRAME_RESP_HEAD = 0x02,
    SVY_FRAME_RESP_DATA = 0x03,
    SVY_FRAME_RESP_END = 0x04,
    SVY_FRAME_EVT_STATUS = 0x10,
    SVY_FRAME_EVT_LOG = 0x11,
} svy_frame_type_t;

uint16_t svy_crc16_ccitt(const uint8_t *data, size_t len);

/* Writes the wire form (COBS + trailing 0x00) of one frame into out.
 * Returns the byte count, or 0 if the payload is too long or cap is short. */
size_t svy_frame_encode(svy_frame_type_t type, uint16_t id, const uint8_t *payload, size_t len,
                        uint8_t *out, size_t cap);

typedef struct {
    uint8_t type;              /* svy_frame_type_t; unchecked, the peer can send any byte */
    uint16_t id;
    const uint8_t *payload;    /* points into the decoder buffer */
    size_t len;
} svy_frame_t;

/* Stream decoder. `buf` must hold SVY_FRAME_WIRE_MAX bytes (or less to cap
 * the accepted frame size, e.g. for requests). */
typedef struct {
    uint8_t *buf;
    size_t cap;
    size_t len;
    bool overflow;             /* current frame too long: drop until 0x00 */
    uint32_t frames;           /* valid frames */
    uint32_t errors;           /* COBS/CRC/length errors and overflows */
} svy_frame_decoder_t;

void svy_frame_decoder_init(svy_frame_decoder_t *d, uint8_t *buf, size_t cap);
/* Feeds one byte. Returns true when a valid frame completed; `out` then
 * points into the decoder buffer until the next push. Empty frames (two
 * 0x00 in a row) are ignored silently. */
bool svy_frame_push(svy_frame_decoder_t *d, uint8_t byte, svy_frame_t *out);

#endif /* SVY_FRAME_H */

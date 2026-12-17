#include "svy_frame.h"

#include <string.h>

uint16_t svy_crc16_ccitt(const uint8_t *data, size_t len)
{
    uint16_t crc = 0xFFFFu;
    for (size_t i = 0u; i < len; ++i) {
        crc ^= (uint16_t)((unsigned)data[i] << 8);
        for (unsigned b = 0u; b < 8u; ++b) {
            crc = (crc & 0x8000u) != 0u ? (uint16_t)((crc << 1) ^ 0x1021u) : (uint16_t)(crc << 1);
        }
    }
    return crc;
}

/* COBS-encodes one logical byte stream piece by piece. */
typedef struct {
    uint8_t *out;
    size_t cap;
    size_t pos;                /* next write position */
    size_t code_pos;           /* where the current block's code byte goes */
    uint8_t code;              /* bytes in the current block + 1 */
    bool overflow;
} cobs_enc_t;

static void cobs_start(cobs_enc_t *e, uint8_t *out, size_t cap)
{
    e->out = out;
    e->cap = cap;
    e->code_pos = 0u;
    e->pos = 1u;
    e->code = 1u;
    e->overflow = cap < 1u;
}

static void cobs_byte(cobs_enc_t *e, uint8_t b)
{
    if (e->overflow) {
        return;
    }
    if (b == 0u) {
        e->out[e->code_pos] = e->code;
        e->code_pos = e->pos++;
        e->code = 1u;
    } else {
        if (e->pos >= e->cap) {
            e->overflow = true;
            return;
        }
        e->out[e->pos++] = b;
        e->code++;
        if (e->code == 0xFFu) {
            e->out[e->code_pos] = e->code;
            e->code_pos = e->pos++;
            e->code = 1u;
        }
    }
    if (e->pos > e->cap) {
        e->overflow = true;
    }
}

static size_t cobs_finish(cobs_enc_t *e)
{
    if (e->overflow || e->pos >= e->cap) {
        return 0u;
    }
    e->out[e->code_pos] = e->code;
    e->out[e->pos++] = 0x00u;
    return e->pos;
}

size_t svy_frame_encode(uint8_t type, uint16_t id, const uint8_t *payload, size_t len,
                        uint8_t *out, size_t cap)
{
    if (len > SVY_FRAME_PAYLOAD_MAX) {
        return 0u;
    }
    const uint8_t hdr[3] = {type, (uint8_t)id, (uint8_t)(id >> 8)};
    uint16_t crc = 0xFFFFu;
    cobs_enc_t e;
    cobs_start(&e, out, cap);
    /* CRC computed incrementally over header + payload. */
    for (size_t i = 0u; i < sizeof(hdr); ++i) {
        cobs_byte(&e, hdr[i]);
    }
    crc = svy_crc16_ccitt(hdr, sizeof(hdr));
    for (size_t i = 0u; i < len; ++i) {
        crc ^= (uint16_t)((unsigned)payload[i] << 8);
        for (unsigned b = 0u; b < 8u; ++b) {
            crc = (crc & 0x8000u) != 0u ? (uint16_t)((crc << 1) ^ 0x1021u) : (uint16_t)(crc << 1);
        }
        cobs_byte(&e, payload[i]);
    }
    cobs_byte(&e, (uint8_t)crc);
    cobs_byte(&e, (uint8_t)(crc >> 8));
    return cobs_finish(&e);
}

void svy_frame_decoder_init(svy_frame_decoder_t *d, uint8_t *buf, size_t cap)
{
    memset(d, 0, sizeof(*d));
    d->buf = buf;
    d->cap = cap;
}

/* In-place COBS decode; returns the decoded length or SIZE_MAX on error. */
static size_t cobs_decode(uint8_t *buf, size_t len)
{
    size_t in = 0u;
    size_t out = 0u;
    while (in < len) {
        const uint8_t code = buf[in++];
        if (code == 0u) {
            return SIZE_MAX;
        }
        const size_t n = (size_t)code - 1u;
        if (n > len - in) {
            return SIZE_MAX;
        }
        memmove(&buf[out], &buf[in], n);
        out += n;
        in += n;
        if (code != 0xFFu && in < len) {
            buf[out++] = 0u;
        }
    }
    return out;
}

bool svy_frame_push(svy_frame_decoder_t *d, uint8_t byte, svy_frame_t *out)
{
    if (byte != 0u) {
        if (d->len >= d->cap) {
            d->overflow = true;
        } else if (!d->overflow) {
            d->buf[d->len++] = byte;
        }
        return false;
    }
    /* Delimiter: decode what was collected. */
    const size_t wire_len = d->len;
    const bool overflow = d->overflow;
    d->len = 0u;
    d->overflow = false;
    if (overflow) {
        d->errors++;
        return false;
    }
    if (wire_len == 0u) {
        return false;
    }
    const size_t n = cobs_decode(d->buf, wire_len);
    if (n == SIZE_MAX || n < SVY_FRAME_OVERHEAD || n - SVY_FRAME_OVERHEAD > SVY_FRAME_PAYLOAD_MAX) {
        d->errors++;
        return false;
    }
    const uint16_t crc = (uint16_t)(d->buf[n - 2u] | ((unsigned)d->buf[n - 1u] << 8));
    if (svy_crc16_ccitt(d->buf, n - 2u) != crc) {
        d->errors++;
        return false;
    }
    out->type = d->buf[0];
    out->id = (uint16_t)(d->buf[1] | ((unsigned)d->buf[2] << 8));
    out->payload = &d->buf[3];
    out->len = n - SVY_FRAME_OVERHEAD;
    d->frames++;
    return true;
}

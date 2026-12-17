// USB link framing (docs/link-protocol.md): COBS + 0x00 delimiter, decoded
// frame = type u8 | id u16 LE | payload | CRC-16/CCITT-FALSE u16 LE.
// Same test vector as Tests/esp32/test_frame.c and tools/svy.py.

export const FRAME = {
  REQ: 0x01,
  RESP_HEAD: 0x02,
  RESP_DATA: 0x03,
  RESP_END: 0x04,
  EVT_STATUS: 0x10,
  EVT_LOG: 0x11,
} as const;

export const PAYLOAD_MAX = 4096;

export interface Frame {
  type: number;
  id: number;
  payload: Uint8Array<ArrayBuffer>;
}

export function crc16(data: Uint8Array): number {
  let crc = 0xffff;
  for (const b of data) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function cobsEncode(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(data.length + Math.ceil(data.length / 254) + 1);
  let o = 1;
  let codePos = 0;
  let code = 1;
  for (const b of data) {
    if (b === 0) {
      out[codePos] = code;
      codePos = o++;
      code = 1;
    } else {
      out[o++] = b;
      if (++code === 0xff) {
        out[codePos] = code;
        codePos = o++;
        code = 1;
      }
    }
  }
  out[codePos] = code;
  return out.slice(0, o);
}

export function cobsDecode(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(data.length);
  let i = 0;
  let o = 0;
  while (i < data.length) {
    const code = data[i++];
    if (code === 0 || i + code - 1 > data.length) throw new Error('COBS error');
    out.set(data.subarray(i, i + code - 1), o);
    o += code - 1;
    i += code - 1;
    if (code !== 0xff && i < data.length) out[o++] = 0;
  }
  return out.slice(0, o);
}

/** Wire bytes of one frame, including the trailing 0x00. */
export function encodeFrame(type: number, id: number, payload: Uint8Array = new Uint8Array(0)): Uint8Array<ArrayBuffer> {
  if (payload.length > PAYLOAD_MAX) throw new Error('payload too long');
  const body = new Uint8Array(payload.length + 5);
  body[0] = type;
  body[1] = id & 0xff;
  body[2] = (id >> 8) & 0xff;
  body.set(payload, 3);
  const crc = crc16(body.subarray(0, payload.length + 3));
  body[payload.length + 3] = crc & 0xff;
  body[payload.length + 4] = crc >> 8;
  const enc = cobsEncode(body);
  const wire = new Uint8Array(enc.length + 1);
  wire.set(enc);
  return wire;
}

/** Decodes one frame given without its delimiter. Throws on a bad frame. */
export function decodeFrame(wire: Uint8Array): Frame {
  const d = cobsDecode(wire);
  if (d.length < 5 || d.length - 5 > PAYLOAD_MAX) throw new Error('bad frame length');
  const crc = d[d.length - 2] | (d[d.length - 1] << 8);
  if (crc16(d.subarray(0, d.length - 2)) !== crc) throw new Error('bad CRC');
  return { type: d[0], id: d[1] | (d[2] << 8), payload: d.slice(3, d.length - 2) };
}

/** Stream splitter: feed any chunks, get complete valid frames back. */
export class FrameDecoder {
  private buf = new Uint8Array(PAYLOAD_MAX * 2);
  private len = 0;
  private overflow = false;
  errors = 0;

  push(chunk: Uint8Array): Frame[] {
    const frames: Frame[] = [];
    for (const b of chunk) {
      if (b !== 0) {
        if (this.len < this.buf.length) this.buf[this.len++] = b;
        else this.overflow = true;
        continue;
      }
      const n = this.len;
      const over = this.overflow;
      this.len = 0;
      this.overflow = false;
      if (n === 0) continue;
      if (over) {
        this.errors++;
        continue;
      }
      try {
        frames.push(decodeFrame(this.buf.subarray(0, n)));
      } catch {
        this.errors++;
      }
    }
    return frames;
  }
}

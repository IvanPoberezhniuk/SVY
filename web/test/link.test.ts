// USB link framing and BLE record decoding against the shared vectors of
// docs/link-protocol.md, Tests/esp32/test_frame.c and test_ble_status.c.

import { describe, expect, it } from 'vitest';

import { fromHex } from '@/core/crypto/bytes';
import { decodeBleAp, decodeBleStatus } from '@/core/link/ble-codec';
import { crc16, decodeFrame, encodeFrame, FrameDecoder } from '@/core/link/frame';

const WIRE = fromHex('0301010d474554202f70696e670aa57600');

describe('link frames', () => {
  it('matches the protocol test vector', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29b1);
    expect([...encodeFrame(0x01, 1, new TextEncoder().encode('GET /ping\n'))]).toEqual([...WIRE]);
    const f = decodeFrame(WIRE.subarray(0, WIRE.length - 1));
    expect(f.type).toBe(1);
    expect(f.id).toBe(1);
    expect(new TextDecoder().decode(f.payload)).toBe('GET /ping\n');
  });

  it('round-trips zeros, long runs and the maximum size', () => {
    for (const n of [0, 1, 253, 254, 255, 508, 4096]) {
      for (const gen of [() => 0, (i: number) => (i % 255) + 1, (i: number) => (i * 7) & 255]) {
        const payload = Uint8Array.from({ length: n }, (_, i) => gen(i));
        const wire = encodeFrame(0x03, 0xbeef, payload);
        expect(wire.subarray(0, wire.length - 1).includes(0)).toBe(false);
        const f = decodeFrame(wire.subarray(0, wire.length - 1));
        expect(f.id).toBe(0xbeef);
        expect([...f.payload]).toEqual([...payload]);
      }
    }
  });

  it('resyncs after boot text and bad frames, in any chunking', () => {
    const bad = WIRE.slice();
    bad[6] ^= 1;
    const junk = new TextEncoder().encode('ESP-ROM:esp32s3-20210327\r\n');
    const stream = new Uint8Array([...junk, ...bad, ...WIRE, 0, ...WIRE]);
    for (const step of [1, 3, 17, stream.length]) {
      const d = new FrameDecoder();
      const got = [];
      for (let i = 0; i < stream.length; i += step) got.push(...d.push(stream.subarray(i, i + step)));
      expect(got.length).toBe(2);
      expect(d.errors).toBe(1);
    }
  });
});

describe('BLE records', () => {
  it('decodes the status characteristic', () => {
    const v = new DataView(fromHex('01020b0d341412 1ef47cceedd2045500 2a0145 23'.replace(/ /g, '')).buffer);
    const s = decodeBleStatus(v)!;
    expect(s.gps.status).toBe('fix');
    expect(s.gps.sats).toBe(11);
    expect(s.gps.lat).toBeCloseTo(50.45013, 6);
    expect(s.gps.lon).toBeCloseTo(-30.52347, 6);
    expect(s.survey.aps).toBe(1234);
    expect(s.gps.hdop).toBeCloseTo(0.85, 6);
    expect(s.scan.run).toBe(true);
    expect(s.link.usb).toBe(true);
    expect(s.rec.kid).toBe('set');
    expect(s.rec.state).toBe('recording');
    expect(s.storage.used).toBe(42);
    expect(s.rec.session).toBe(0x2345);
  });

  it('decodes an AP feed record (Tests/esp32/test_ble_status.c)', () => {
    const rec = fromHex('01aabbccddeeffc6060302ffff0045226b341412 1ef47cceed0443616665'.replace(/ /g, ''));
    const ap = decodeBleAp(new DataView(rec.buffer))!;
    expect(ap.bssid).toBe('aa:bb:cc:dd:ee:ff');
    expect(ap.rssi).toBe(-58);
    expect(ap.ch).toBe(6);
    expect(ap.auth).toBe(3);
    expect(ap.n).toBe(0xffff);
    expect(ap.last).toBe(1797408000);
    expect(ap.ssid).toBe('Cafe');
    expect(ap.best![0]).toBeCloseTo(50.45013, 6);
    expect(ap.hidden).toBe(false);
  });
});

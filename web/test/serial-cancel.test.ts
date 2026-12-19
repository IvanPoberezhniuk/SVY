// Cancelling a download on the USB link. The device cannot stop a reply it
// has started (docs/link-protocol.md), so the rest must be drained before the
// next request goes out, and must not leak into its reply.

import { afterEach, expect, it, vi } from 'vitest';

import type { Device } from '@/core/link/device';
import { encodeFrame, FRAME, FrameDecoder, type Frame } from '@/core/link/frame';
import { openSerial } from '@/core/link/serial';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);
const bytes = (t: string): Uint8Array => new TextEncoder().encode(t);
const OK = new Uint8Array([200, 0, 1, 255, 255, 255, 255]);

let dev: Device | null = null;

/** A port whose device side is driven by the test; pings are answered. */
async function fakeLink() {
  const reqs: Frame[] = [];
  const decoder = new FrameDecoder();
  let out!: ReadableStreamDefaultController<Uint8Array>;
  const send = (type: number, id: number, payload?: Uint8Array): void => out.enqueue(encodeFrame(type, id, payload));
  const port = {
    readable: new ReadableStream<Uint8Array>({ start: (c) => { out = c; } }),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        for (const f of decoder.push(chunk)) {
          if (text(f.payload).startsWith('GET /ping')) {
            send(FRAME.RESP_HEAD, f.id, OK);
            send(FRAME.RESP_END, f.id);
          } else {
            reqs.push(f);
          }
        }
      },
    }),
    open: async () => undefined,
    close: async () => undefined,
    setSignals: async () => undefined,
    getInfo: () => ({}),
  };
  vi.stubGlobal('navigator', { serial: { requestPort: async () => port } });
  dev = await openSerial({ status: () => undefined, ap: () => undefined, log: () => undefined, closed: () => undefined });
  return { dev, reqs, send };
}

const settle = (): Promise<void> => new Promise((r) => { setTimeout(r, 20); });

afterEach(async () => {
  await dev?.close();
  dev = null;
  vi.unstubAllGlobals();
});

it('cancel answers at once; the next request waits for the old reply to end', async () => {
  const { dev: d, reqs, send } = await fakeLink();
  const abort = new AbortController();
  const seen: number[] = [];
  const file = d.request('GET', '/api/sessions/1', undefined, { signal: abort.signal, onProgress: (n) => seen.push(n) });
  await vi.waitFor(() => expect(reqs.length).toBe(1));
  const id = reqs[0]!.id;
  send(FRAME.RESP_HEAD, id, OK);
  send(FRAME.RESP_DATA, id, bytes('old-'));
  send(FRAME.RESP_DATA, id, bytes('old-'));
  await vi.waitFor(() => expect(seen).toEqual([4, 8]));

  abort.abort();
  await expect(file).rejects.toThrow('cancelled');

  const next = d.request('GET', '/api/key');
  send(FRAME.RESP_DATA, id, bytes('rest'));
  await settle();
  expect(reqs.length).toBe(1);
  expect(seen).toEqual([4, 8]);

  send(FRAME.RESP_END, id);
  await vi.waitFor(() => expect(reqs.length).toBe(2));
  send(FRAME.RESP_HEAD, reqs[1]!.id, OK);
  send(FRAME.RESP_DATA, reqs[1]!.id, bytes('new'));
  send(FRAME.RESP_END, reqs[1]!.id);
  expect(text((await next).data)).toBe('new');
});

it('a request cancelled while it is queued is never sent', async () => {
  const { dev: d, reqs, send } = await fakeLink();
  const first = d.request('GET', '/api/key');
  await vi.waitFor(() => expect(reqs.length).toBe(1));
  const abort = new AbortController();
  const queued = d.request('GET', '/api/sessions/1', undefined, { signal: abort.signal });
  abort.abort();
  await expect(queued).rejects.toThrow('cancelled');
  send(FRAME.RESP_HEAD, reqs[0]!.id, OK);
  send(FRAME.RESP_END, reqs[0]!.id);
  await first;
  await settle();
  expect(reqs.length).toBe(1);
});

// USB link over Web Serial (docs/link-protocol.md). Chrome/Edge on desktop;
// needs a secure context (HTTPS or localhost) and a user gesture to pick the
// port.

import type { Status } from '../api';
import type { Device, DeviceEvents, Reply, RequestOptions } from './device';
import { concat } from '../crypto/bytes';
import { encodeFrame, FRAME, FrameDecoder } from './frame';

export const LINK_BAUD = 921600;
/** CH343 USB-UART on the Sixspan board (WCH vendor id). */
const CH343_VID = 0x1a86;
const KEEPALIVE_MS = 2000;
const TIMEOUT_MS = 5000;

interface Pending {
  id: number;
  status: number;
  binary: boolean;
  chunks: Uint8Array[];
  bytes: number;
  opts: RequestOptions;
  timer: ReturnType<typeof setTimeout>;
  resolve(r: Reply): void;
  reject(e: Error): void;
}

const dec = new TextDecoder();
const enc = new TextEncoder();

export function serialSupported(): boolean {
  return 'serial' in navigator && window.isSecureContext;
}

export async function openSerial(ev: DeviceEvents): Promise<Device> {
  const serial = navigator.serial;
  if (serial === undefined) throw new Error('Web Serial is not available in this browser (use Chrome or Edge on a PC)');
  const port = await serial.requestPort({ filters: [{ usbVendorId: CH343_VID }] });
  await port.open({ baudRate: LINK_BAUD, bufferSize: 16384 });
  // DTR/RTS deasserted: the CH343 auto-reset circuit then leaves EN and IO0 alone.
  await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  const dev = new SerialDevice(port, ev);
  dev.start();
  return dev;
}

class SerialDevice implements Device {
  readonly kind = 'usb' as const;
  readonly full = true;
  readonly name: string;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private decoder = new FrameDecoder();
  private queue: Promise<unknown> = Promise.resolve();
  private pending: Pending | null = null;
  private nextId = 1;
  private keepalive: ReturnType<typeof setInterval> | undefined;
  private lastRequest = 0;
  private closed = false;

  constructor(private port: SerialPort, private ev: DeviceEvents) {
    if (port.writable === null) throw new Error('port not writable');
    this.writer = port.writable.getWriter();
    const info = port.getInfo();
    this.name = `USB ${info.usbVendorId?.toString(16) ?? '?'}:${info.usbProductId?.toString(16) ?? '?'}`;
  }

  start(): void {
    void this.readLoop();
    // The device stays "attached" (status + log events) for 5 s after any frame.
    this.keepalive = setInterval(() => {
      if (Date.now() - this.lastRequest >= KEEPALIVE_MS) void this.request('GET', '/ping').catch(() => undefined);
    }, KEEPALIVE_MS);
    void this.request('GET', '/ping').catch(() => undefined);
  }

  private async readLoop(): Promise<void> {
    try {
      while (this.port.readable !== null && !this.closed) {
        this.reader = this.port.readable.getReader();
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value) for (const f of this.decoder.push(value)) this.onFrame(f.type, f.id, f.payload);
        }
        this.reader.releaseLock();
      }
    } catch (e) {
      this.shutdown(e instanceof Error ? e.message : 'read failed');
      return;
    }
    this.shutdown('port closed');
  }

  private onFrame(type: number, id: number, p: Uint8Array): void {
    if (type === FRAME.EVT_STATUS) {
      try {
        this.ev.status(JSON.parse(dec.decode(p)) as Status);
      } catch {
        /* a malformed event is skipped */
      }
      return;
    }
    if (type === FRAME.EVT_LOG) {
      this.ev.log(dec.decode(p));
      return;
    }
    const r = this.pending;
    if (r === null || id !== r.id) return;
    if (type === FRAME.RESP_HEAD && p.length >= 7) {
      r.status = p[0] | (p[1] << 8);
      r.binary = p[2] === 1;
    } else if (type === FRAME.RESP_DATA) {
      this.arm(r);                                   // data flowing: extend
      if (r.opts.signal?.aborted) {
        r.chunks = [];                               // cancelled: drain only
        return;
      }
      r.chunks.push(p);
      r.bytes += p.length;
      r.opts.onProgress?.(r.bytes);
    } else if (type === FRAME.RESP_END) {
      clearTimeout(r.timer);
      this.pending = null;
      r.resolve({ status: r.status, binary: r.binary, data: concat(...r.chunks) as Uint8Array<ArrayBuffer> });
    }
  }

  private arm(r: Pending): void {
    clearTimeout(r.timer);
    r.timer = setTimeout(() => {
      if (this.pending === r) this.pending = null;
      r.reject(new Error('device did not answer'));
    }, r.opts.timeoutMs ?? TIMEOUT_MS);
  }

  request(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<Reply> {
    // One request at a time (docs/link-protocol.md); later ones queue here.
    const run = async (): Promise<Reply> => {
      if (this.closed) throw new Error('not connected');
      if (opts.signal?.aborted) throw new Error('cancelled');
      this.lastRequest = Date.now();
      const id = this.nextId;
      this.nextId = (this.nextId % 0xffff) + 1;
      const head = enc.encode(`${method} ${path}\n`);
      const bodyBytes = body === undefined ? new Uint8Array(0) : enc.encode(JSON.stringify(body));
      const payload = concat(head, bodyBytes);
      const reply = new Promise<Reply>((resolve, reject) => {
        const r: Pending = { id, status: 0, binary: false, chunks: [], bytes: 0, opts, timer: 0 as never, resolve, reject };
        this.pending = r;
        this.arm(r);
      });
      await this.writer.write(encodeFrame(FRAME.REQ, id, payload));
      return reply;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    const { signal } = opts;
    if (!signal) return p;
    // The device cannot stop a reply it has started. A cancelled caller gets
    // its answer at once, but the queue still waits for `p`: the next request
    // is sent only after the rest of the old reply has been drained.
    return new Promise<Reply>((resolve, reject) => {
      p.then(resolve, reject);
      if (signal.aborted) reject(new Error('cancelled'));
      else signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
    });
  }

  private shutdown(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.keepalive);
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new Error('disconnected'));
      this.pending = null;
    }
    this.ev.closed(reason);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.keepalive);
    try {
      await this.reader?.cancel();
    } catch {
      /* already gone */
    }
    try {
      this.writer.releaseLock();
      await this.port.close();
    } catch {
      /* already gone */
    }
    this.ev.closed('disconnected');
  }
}

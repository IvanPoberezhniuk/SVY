// A connected payload, whatever the transport. USB (Web Serial) carries the
// whole API of docs/api.md; BLE carries status, control and the AP feed
// (docs/ble-gatt.md) and answers everything else with 501 "usb_only".

import type { ApRow } from '../survey/aggregate';
import type { Status } from '../api';

export type LinkKind = 'usb' | 'ble' | 'mock';

export interface Reply {
  status: number;
  binary: boolean;
  data: Uint8Array<ArrayBuffer>;
}

export interface DeviceEvents {
  status(s: Status): void;
  ap(row: ApRow): void;
  log(line: string): void;
  closed(reason: string): void;
}

export interface RequestOptions {
  timeoutMs?: number;
  /** Abort rejects the request at once, even in the middle of a reply. Links
   *  with short replies only (BLE, mock) may ignore it. */
  signal?: AbortSignal;
  /** Reply bytes received so far. */
  onProgress?(bytes: number): void;
}

export interface Device {
  readonly kind: LinkKind;
  readonly name: string;
  /** True when the whole API is available (USB, mock). */
  readonly full: boolean;
  request(method: string, path: string, body?: unknown, opts?: RequestOptions): Promise<Reply>;
  close(): Promise<void>;
}

const enc = new TextEncoder();

export function jsonReply(status: number, doc: unknown): Reply {
  return { status, binary: false, data: enc.encode(JSON.stringify(doc)) as Uint8Array<ArrayBuffer> };
}

export const USB_ONLY = (): Reply =>
  jsonReply(501, { error: 'usb_only', detail: 'needs the USB connection (Bluetooth carries status and control only)' });

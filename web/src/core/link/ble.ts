// BLE link over Web Bluetooth (docs/ble-gatt.md). Chrome on Android and
// desktop; not iOS. The first access triggers pairing: enter the passkey.

import type { Device, DeviceEvents, Reply } from './device';
import { jsonReply, USB_ONLY } from './device';
import { BLE_CONTROL, BLE_FEED, BLE_STATUS, BLE_SVC, decodeBleAp, decodeBleStatus, OP } from './ble-codec';

export function bleSupported(): boolean {
  return 'bluetooth' in navigator && window.isSecureContext;
}

export async function openBle(ev: DeviceEvents): Promise<Device> {
  const bt = navigator.bluetooth;
  if (bt === undefined) throw new Error('Web Bluetooth is not available in this browser (use Chrome; not on iPhone)');
  const device = await bt.requestDevice({ filters: [{ services: [BLE_SVC] }, { namePrefix: 'SVY' }], optionalServices: [BLE_SVC] });
  if (device.gatt === undefined) throw new Error('device has no GATT server');
  const server = await device.gatt.connect();
  const svc = await server.getPrimaryService(BLE_SVC);
  const status = await svc.getCharacteristic(BLE_STATUS);
  const control = await svc.getCharacteristic(BLE_CONTROL);
  const dev = new BleDevice(device, server, control, ev);
  device.addEventListener('gattserverdisconnected', () => dev.lost());

  status.addEventListener('characteristicvaluechanged', () => {
    const s = status.value ? decodeBleStatus(status.value) : null;
    if (s) ev.status(s);
  });
  // The first encrypted access asks the phone to pair (passkey).
  const first = decodeBleStatus(await status.readValue());
  if (first) ev.status(first);
  await status.startNotifications();
  try {
    const feed = await svc.getCharacteristic(BLE_FEED);
    feed.addEventListener('characteristicvaluechanged', () => {
      const row = feed.value ? decodeBleAp(feed.value) : null;
      if (row) ev.ap(row);
    });
    await feed.startNotifications();
  } catch {
    ev.log('this firmware has no AP feed characteristic; the AP table stays empty over BLE');
  }
  return dev;
}

class BleDevice implements Device {
  readonly kind = 'ble' as const;
  readonly full = false;
  readonly name: string;
  private closed = false;

  constructor(
    device: BluetoothDevice,
    private server: BluetoothRemoteGATTServer,
    private control: BluetoothRemoteGATTCharacteristic,
    private ev: DeviceEvents,
  ) {
    this.name = device.name ?? 'SVY';
  }

  private async op(code: number): Promise<Reply> {
    await this.control.writeValueWithResponse(new Uint8Array([code]));
    return jsonReply(200, { ok: true });
  }

  async request(method: string, path: string, body?: unknown): Promise<Reply> {
    const run = (body as { run?: unknown } | undefined)?.run === true;
    if (method === 'GET' && path === '/ping') return jsonReply(200, { ok: true });
    if (method === 'POST' && path === '/api/scan') return this.op(run ? OP.SCAN_START : OP.SCAN_STOP);
    if (method === 'POST' && path === '/api/record') return this.op(run ? OP.NEW_SESS : OP.CLOSE_SESS);
    if (method === 'POST' && path === '/api/mark') return this.op(OP.MARK);
    return USB_ONLY();
  }

  lost(): void {
    if (this.closed) return;
    this.closed = true;
    this.ev.closed('Bluetooth link lost');
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.server.disconnect();
    this.ev.closed('disconnected');
  }
}

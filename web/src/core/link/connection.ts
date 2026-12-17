// The one current device connection. Opening a new one closes the old.

import { openBle } from './ble';
import type { Device, DeviceEvents, LinkKind } from './device';
import { openSerial } from './serial';

let current: Device | null = null;

export function device(): Device | null {
  return current;
}

export async function open(kind: LinkKind, ev: DeviceEvents): Promise<Device> {
  await close();
  let dev: Device;
  if (kind === 'usb') {
    dev = await openSerial(ev);
  } else if (kind === 'ble') {
    dev = await openBle(ev);
  } else {
    if (!import.meta.env.DEV) throw new Error('the mock device exists only in dev builds');
    dev = await (await import('./mock')).openMock(ev);
  }
  current = dev;
  return dev;
}

export async function close(): Promise<void> {
  const d = current;
  current = null;
  await d?.close();
}

/** Called when a device reports it closed by itself (unplugged, out of range). */
export function forget(d: Device): void {
  if (current === d) current = null;
}

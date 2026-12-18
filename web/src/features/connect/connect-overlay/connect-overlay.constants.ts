import { bleSupported } from '@/core/link/ble';
import { serialSupported } from '@/core/link/serial';

export const secure = window.isSecureContext;
export const USB_OFF = !secure ? 'Needs HTTPS or localhost.' : serialSupported() ? null : 'Needs Chrome or Edge on a computer.';
export const BLE_OFF = !secure
  ? 'Needs HTTPS or localhost.'
  : bleSupported() ? null : 'Needs Chrome on Android or a computer. iPhone browsers have no Web Bluetooth.';

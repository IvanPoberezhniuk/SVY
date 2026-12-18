import { type Config } from '@/core/api';

export type Load = { kind: 'usb_only' } | { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; config: Config };

/** The form as edited: text fields stay strings until they are saved. */
export interface Draft {
  mode: Config['scan_mode'];
  dwell: string;
  /** Ascending. */
  channels: number[];
  autostart: boolean;
  /** '' = keep the current passkey. */
  passkey: string;
}

export interface DraftErrors {
  dwell?: string;
  channels?: string;
  passkey?: string;
}

export interface ChannelPreset {
  label: string;
  channels: readonly number[];
}

import { type Config } from '@/core/api';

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
  title: string;
  channels: readonly number[];
}

import { type ChannelPreset } from './payload-settings.types';

export const CHANNELS = Array.from({ length: 13 }, (_, i) => i + 1);

/** Firmware limits (svy_config.c): dwell 50..1500 ms, passkey 0..999999. */
export const DWELL_MIN_MS = 50;
export const DWELL_MAX_MS = 1500;
export const PASSKEY_DIGITS = 6;

export const CHANNEL_PRESETS: readonly ChannelPreset[] = [
  { label: 'All', title: 'Scan every channel', channels: CHANNELS },
  /** The three non-overlapping 20 MHz channels: most APs sit on them. */
  { label: '1 · 6 · 11', title: 'Scan only channels 1, 6 and 11, where most networks are', channels: [1, 6, 11] },
  { label: 'None', title: 'Clear all, then pick your own', channels: [] },
];

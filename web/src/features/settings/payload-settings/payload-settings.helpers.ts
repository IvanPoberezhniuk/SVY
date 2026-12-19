import { type Config, type ConfigUpdate } from '@/core/api';

import { DWELL_MAX_MS, DWELL_MIN_MS, PASSKEY_DIGITS } from './payload-settings.constants';
import { type Draft, type DraftErrors } from './payload-settings.types';

export const toDraft = (c: Config): Draft => ({
  mode: c.scan_mode,
  dwell: String(c.dwell_ms),
  channels: [...c.channels].sort((a, b) => a - b),
  adaptive: c.adaptive,
  autostart: c.autostart,
  passkey: '',
});

/** Only the fields that differ from the payload's config. */
export function configUpdate(c: Config, d: Draft): ConfigUpdate {
  const u: ConfigUpdate = {};
  if (d.mode !== c.scan_mode) u.scan_mode = d.mode;
  if (Number(d.dwell) !== c.dwell_ms) u.dwell_ms = Number(d.dwell);
  if (d.channels.join() !== [...c.channels].sort((a, b) => a - b).join()) u.channels = d.channels;
  if (d.adaptive !== c.adaptive) u.adaptive = d.adaptive;
  if (d.autostart !== c.autostart) u.autostart = d.autostart;
  if (d.passkey !== '') u.ble_passkey = Number(d.passkey);
  return u;
}

export function draftErrors(d: Draft): DraftErrors {
  const e: DraftErrors = {};
  const dwell = Number(d.dwell);
  if (d.dwell.trim() === '' || !Number.isInteger(dwell) || dwell < DWELL_MIN_MS || dwell > DWELL_MAX_MS) {
    e.dwell = `${DWELL_MIN_MS}–${DWELL_MAX_MS} ms.`;
  }
  if (d.channels.length === 0) e.channels = 'Pick at least one channel.';
  if (d.passkey !== '' && !new RegExp(`^\\d{${PASSKEY_DIGITS}}$`).test(d.passkey)) e.passkey = `Exactly ${PASSKEY_DIGITS} digits.`;
  return e;
}

/** Estimated time for one pass over the picked channels, in seconds: dwell
 *  only (channel switch and home-channel time not counted). */
export const sweepSeconds = (channels: number, dwellMs: number): number => (channels * dwellMs) / 1000;

export function toggleChannel(channels: readonly number[], ch: number): number[] {
  return channels.includes(ch) ? channels.filter((c) => c !== ch) : [...channels, ch].sort((a, b) => a - b);
}

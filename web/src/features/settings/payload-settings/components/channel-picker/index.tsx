// 2.4 GHz channel picker: one compact toggle per channel (13 in a row, 7 + 6
// in a narrow card) and preset links (All, 1 · 6 · 11, None).

import { cx } from '@/shared/lib/cx';
import s from '@/features/settings/settings.module.css';

import { CHANNEL_PRESETS, CHANNELS } from '../../payload-settings.constants';
import { toggleChannel } from '../../payload-settings.helpers';

export function ChannelPicker({ value, onChange, disabled, labelledBy }: {
  value: number[];
  onChange: (channels: number[]) => void;
  disabled?: boolean;
  labelledBy: string;
}) {
  return (
    <>
      <div className={s.chanWrap}>
        <div role="group" aria-labelledby={labelledBy} className={s.chans}>
          {CHANNELS.map((ch) => {
            const on = value.includes(ch);
            return (
              <button
                key={ch}
                type="button"
                aria-pressed={on}
                aria-label={`Channel ${ch}`}
                title={`Channel ${ch}`}
                disabled={disabled}
                className={cx(s.chan, on && s.chanOn)}
                onClick={() => onChange(toggleChannel(value, ch))}
              >
                {ch}
              </button>
            );
          })}
        </div>
      </div>
      <div className={s.presets}>
        {CHANNEL_PRESETS.map((p) => {
          const on = p.channels.join() === value.join();
          return (
            <button
              key={p.label}
              type="button"
              disabled={disabled || on}
              className={cx(s.preset, on && s.presetOn)}
              onClick={() => onChange([...p.channels])}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </>
  );
}

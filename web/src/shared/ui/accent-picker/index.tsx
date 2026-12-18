// Colour theme picker: one round swatch per theme (Amber, Blue, ...), the one
// in use ringed. Applies at once and is saved (theme/current.ts). Used in
// Settings > Appearance and in the map settings panel (`compact`).

import type { CSSProperties } from 'react';

import { ACCENT_IDS, ACCENTS, setAccent, useAccent } from '@/theme';

import { cx } from '@/shared/lib/cx';
import s from './accent-picker.module.css';

interface Props {
  /** Smaller swatches, to fit the map settings panel. */
  compact?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

export function AccentPicker({ compact, className, ...aria }: Props) {
  const accent = useAccent();
  return (
    <div role="radiogroup" className={cx(s.group, compact && s.compact, className)} {...aria}>
      {ACCENT_IDS.map((id) => {
        const on = id === accent;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={ACCENTS[id].label}
            title={ACCENTS[id].label}
            className={cx(s.swatch, on && s.on)}
            style={{ '--swatch': ACCENTS[id].swatch } as CSSProperties}
            onClick={() => setAccent(id)}
          />
        );
      })}
    </div>
  );
}

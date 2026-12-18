// One labelled setting: a label line (with an optional note at its right),
// the control, then a help or error line. `inline` puts the control at the
// right of the label and help (a switch).

import { useId, type ReactNode } from 'react';

import { cx } from '@/shared/lib/cx';
import { Text } from '@/shared/ui';
import s from '@/features/settings/settings.module.css';

export function SettingField({ label, note, help, error, inline, children }: {
  label: string;
  note?: ReactNode;
  help?: ReactNode;
  error?: string;
  inline?: boolean;
  /** Gets the label's id, for aria-labelledby. */
  children: (labelId: string) => ReactNode;
}) {
  const id = useId();
  const sub = error
    ? <Text as="p" tone="err" role="alert" className={s.help}>{error}</Text>
    : help && <Text as="p" tone="muted" className={s.help}>{help}</Text>;
  return (
    <div className={cx(s.field, inline && s.inline)}>
      <div className={s.fieldText}>
        <div className={s.fieldHead}>
          <span id={id} className={s.fieldLabel}>{label}</span>
          {note !== undefined && <Text tone="muted" className={s.note}>{note}</Text>}
        </div>
        {inline && sub}
      </div>
      {children(id)}
      {!inline && sub}
    </div>
  );
}

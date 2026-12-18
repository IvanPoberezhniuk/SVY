// Appearance: the colour theme (tint of text, accent and map controls), one
// row. Saved in this browser; works with or without a payload connected.

import { useId } from 'react';

import { AccentPicker, Card, Text } from '@/shared/ui';
import s from '@/features/settings/settings.module.css';

export function AppearanceCard() {
  const id = useId();
  return (
    <Card>
      <div className={s.lookRow}>
        <div>
          <h2 id={id} className={s.lookTitle}>Appearance</h2>
          <Text tone="muted" className={s.note}>Accent colour, this browser only</Text>
        </div>
        <AccentPicker aria-labelledby={id} />
      </div>
    </Card>
  );
}

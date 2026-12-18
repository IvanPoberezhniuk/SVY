// Appearance: the colour theme (tint of text, accent and map controls). Saved
// in this browser; works with or without a payload connected.

import { useId } from 'react';

import { ACCENTS, useAccent } from '@/theme';
import { AccentPicker, Card, Text } from '@/shared/ui';

export function AppearanceCard() {
  const accent = useAccent();
  const id = useId();
  return (
    <Card title="Appearance">
      <Text as="p" tone="muted" id={id}>{`Color: ${ACCENTS[accent].label}`}</Text>
      <AccentPicker aria-labelledby={id} />
    </Card>
  );
}

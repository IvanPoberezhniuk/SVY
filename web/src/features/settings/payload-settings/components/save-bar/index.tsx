// Sticks to the bottom of the view while the payload settings have unsaved
// changes; gone when there are none.

import { Button, Text } from '@/shared/ui';
import s from '@/features/settings/settings.module.css';

export function SaveBar({ changes, invalid, busy, onDiscard, onSave }: {
  changes: number;
  invalid: boolean;
  busy: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  if (changes === 0) return null;
  return (
    <div className={s.saveBar} role="region" aria-label="Unsaved changes">
      <Text tone={invalid ? 'err' : 'muted'} className={s.saveText}>
        {invalid ? 'Fix the marked fields' : `${changes} unsaved ${changes === 1 ? 'change' : 'changes'}`}
      </Text>
      <Button size="small" disabled={busy} onClick={onDiscard}>Discard</Button>
      <Button size="small" variant="primary" disabled={busy || invalid} onClick={onSave}>{busy ? 'Saving…' : 'Save'}</Button>
    </div>
  );
}

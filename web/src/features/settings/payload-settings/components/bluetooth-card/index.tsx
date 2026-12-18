// Bluetooth: the pairing passkey. Write-only: the payload never sends it back.

import { Card, TextField } from '@/shared/ui';

import { PASSKEY_DIGITS } from '../../payload-settings.constants';
import { type Draft, type DraftErrors } from '../../payload-settings.types';

export function BluetoothCard({ passkey, errors, onChange, disabled }: {
  passkey: string;
  errors: DraftErrors;
  onChange: (patch: Partial<Draft>) => void;
  disabled?: boolean;
}) {
  return (
    <Card title="Bluetooth">
      <TextField
        label="New pairing passkey"
        inputMode="numeric"
        pattern={`\\d{${PASSKEY_DIGITS}}`}
        maxLength={PASSKEY_DIGITS}
        placeholder="6 digits"
        autoComplete="off"
        value={passkey}
        // Digits only: a passkey may start with 0, so it stays a string.
        onChange={(e) => onChange({ passkey: e.target.value.replace(/\D/g, '').slice(0, PASSKEY_DIGITS) })}
        error={!!errors.passkey}
        helperText={errors.passkey ?? 'Leave empty to keep the current one. Bonded phones keep working; new phones pair with the new passkey.'}
        disabled={disabled}
        fullWidth
        margin="normal"
      />
    </Card>
  );
}

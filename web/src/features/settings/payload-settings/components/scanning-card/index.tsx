// Scanning: mode, channels, dwell, channel order and autostart.

import { Card, InputAdornment, Switch, TextField, ToggleButton, ToggleButtonGroup } from '@/shared/ui';

import { CHANNELS, DWELL_MAX_MS, DWELL_MIN_MS } from '../../payload-settings.constants';
import { sweepSeconds } from '../../payload-settings.helpers';
import { type Draft, type DraftErrors } from '../../payload-settings.types';
import { ChannelPicker } from '../channel-picker';
import { SettingField } from '../setting-field';

const MODE_HELP: Record<Draft['mode'], string> = {
  passive: 'Listens for beacons only; sends nothing.',
  active: 'Also sends probe requests: APs answer sooner, but the payload is no longer silent.',
};

export function ScanningCard({ draft: d, errors, onChange, disabled }: {
  draft: Draft;
  errors: DraftErrors;
  onChange: (patch: Partial<Draft>) => void;
  disabled?: boolean;
}) {
  const dwell = Number(d.dwell);
  const sweep = errors.dwell || d.channels.length === 0
    ? undefined
    : `One sweep ≈ ${d.channels.length} ch × ${dwell} ms = ${sweepSeconds(d.channels.length, dwell).toFixed(2)} s`;
  return (
    <Card title="Scanning">
      <SettingField label="Mode" help={MODE_HELP[d.mode]}>
        {(id) => (
          <ToggleButtonGroup value={d.mode} onChange={(mode) => onChange({ mode })} aria-labelledby={id} disabled={disabled}>
            <ToggleButton value="passive">Passive</ToggleButton>
            <ToggleButton value="active">Active</ToggleButton>
          </ToggleButtonGroup>
        )}
      </SettingField>
      <SettingField label="Channels" note={`${d.channels.length} of ${CHANNELS.length}`} error={errors.channels}>
        {(id) => <ChannelPicker value={d.channels} onChange={(channels) => onChange({ channels })} labelledBy={id} disabled={disabled} />}
      </SettingField>
      <TextField
        label="Dwell per channel"
        type="number"
        inputMode="numeric"
        min={DWELL_MIN_MS}
        max={DWELL_MAX_MS}
        step={10}
        value={d.dwell}
        onChange={(e) => onChange({ dwell: e.target.value })}
        endAdornment={<InputAdornment position="end">ms</InputAdornment>}
        error={!!errors.dwell}
        helperText={errors.dwell ?? sweep}
        disabled={disabled}
        fullWidth
        margin="normal"
      />
      {d.adaptive !== undefined && (
        <SettingField
          inline
          label="Busy channels more often"
          help="Returns sooner to channels where APs were just heard. Quiet channels are still scanned, but a full sweep takes longer."
        >
          {(id) => (
            <Switch checked={d.adaptive ?? false} onChange={(e) => onChange({ adaptive: e.target.checked })} aria-labelledby={id} disabled={disabled} />
          )}
        </SettingField>
      )}
      <SettingField
        inline
        label="Record at power-up"
        help="Starts scanning and recording as soon as the payload boots (needs an owner key)."
      >
        {(id) => (
          <Switch checked={d.autostart} onChange={(e) => onChange({ autostart: e.target.checked })} aria-labelledby={id} disabled={disabled} />
        )}
      </SettingField>
    </Card>
  );
}

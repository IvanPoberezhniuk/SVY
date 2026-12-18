import { useState } from 'react';

import { api, type Config, type ConfigUpdate } from '@/core/api';
import { errMsg } from '@/shared/lib/errors';
import {
  Button, Checkbox, FormControlLabel, FormGroup, InputAdornment, MenuItem, Row, Select, Switch, TextField, toast,
} from '@/shared/ui';
import s from '@/features/settings/settings.module.css';

import { CHAN_GRID, CHANNELS } from '../../config-card.constants';

export function ConfigForm({ config: c, onSaved }: { config: Config; onSaved: () => void }) {
  const [mode, setMode] = useState(c.scan_mode);
  const [dwell, setDwell] = useState(String(c.dwell_ms));
  const [chans, setChans] = useState(() => new Set(c.channels));
  const [autostart, setAutostart] = useState(c.autostart);
  const [passkey, setPasskey] = useState('');

  const toggleChan = (ch: number): void =>
    setChans((prev) => {
      const next = new Set(prev);
      if (!next.delete(ch)) next.add(ch);
      return next;
    });

  const save = async (): Promise<void> => {
    const u: ConfigUpdate = {};
    if (mode !== c.scan_mode) u.scan_mode = mode;
    if (Number(dwell) !== c.dwell_ms) u.dwell_ms = Number(dwell);
    const sel = CHANNELS.filter((ch) => chans.has(ch));
    if (sel.join() !== c.channels.join()) u.channels = sel;
    if (autostart !== c.autostart) u.autostart = autostart;
    if (passkey !== '') u.ble_passkey = Number(passkey);
    if (Object.keys(u).length === 0) return toast('nothing changed');
    if (u.channels?.length === 0) return toast('select at least one channel', 'err');
    try {
      await api.setConfig(u);
      toast('saved');
      onSaved();
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  };

  return (
    <>
      <h3>Scanner</h3>
      <Select
        label="Mode"
        helperText="Passive only listens for beacons; active also sends probe requests."
        value={mode}
        onChange={setMode}
        fullWidth
        margin="normal"
      >
        <MenuItem value="passive">passive (no probes)</MenuItem>
        <MenuItem value="active">active (sends probe requests)</MenuItem>
      </Select>
      <TextField
        label="Dwell per channel"
        type="number"
        min={50}
        max={1500}
        value={dwell}
        onChange={(e) => setDwell(e.target.value)}
        endAdornment={<InputAdornment position="end">ms</InputAdornment>}
        fullWidth
        margin="normal"
      />
      <FormGroup label="Channels" margin="normal" className={s.chans} style={CHAN_GRID}>
        {CHANNELS.map((ch) => (
          <FormControlLabel
            key={ch}
            variant="chip"
            className={s.chan}
            control={<Checkbox checked={chans.has(ch)} onChange={() => toggleChan(ch)} />}
            label={`Channel ${ch}`}
          />
        ))}
      </FormGroup>
      <FormControlLabel
        control={<Switch checked={autostart} onChange={(e) => setAutostart(e.target.checked)} />}
        label="Scan and record at power-up"
      />
      <h3>Bluetooth</h3>
      <TextField
        label="BLE passkey (6 digits)"
        helperText="Bonded phones keep working; new phones pair with the new passkey."
        type="number"
        min={0}
        max={999999}
        placeholder="unchanged"
        autoComplete="off"
        value={passkey}
        onChange={(e) => setPasskey(e.target.value)}
        fullWidth
        margin="normal"
      />
      <Row>
        <Button variant="primary" onClick={() => void save()}>Save</Button>
      </Row>
    </>
  );
}

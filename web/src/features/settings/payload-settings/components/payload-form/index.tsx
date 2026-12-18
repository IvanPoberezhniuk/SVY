// The payload settings form: one draft across the Scanning and Bluetooth
// cards, saved together from the save bar.

import { useState } from 'react';

import { api, type Config } from '@/core/api';
import { errMsg } from '@/shared/lib/errors';
import { toast } from '@/shared/ui';

import { configUpdate, draftErrors, toDraft } from '../../payload-settings.helpers';
import { type Draft } from '../../payload-settings.types';
import { BluetoothCard } from '../bluetooth-card';
import { SaveBar } from '../save-bar';
import { ScanningCard } from '../scanning-card';

export function PayloadForm({ config, onSaved }: { config: Config; onSaved: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(config));
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<Draft>): void => setDraft((d) => ({ ...d, ...patch }));

  const update = configUpdate(config, draft);
  const changes = Object.keys(update).length;
  const errors = draftErrors(draft);
  const invalid = Object.keys(errors).length > 0;

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await api.setConfig(update);
      toast('saved');
      // The passkey is write-only, so a reload cannot clear it (and the config
      // may come back unchanged, which keeps this form mounted).
      change({ passkey: '' });
      onSaved();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ScanningCard draft={draft} errors={errors} onChange={change} disabled={busy} />
      <BluetoothCard passkey={draft.passkey} errors={errors} onChange={change} disabled={busy} />
      <SaveBar changes={changes} invalid={invalid} busy={busy} onDiscard={() => setDraft(toDraft(config))} onSave={() => void save()} />
    </>
  );
}

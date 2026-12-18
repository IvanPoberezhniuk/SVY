import { useEffect, useRef, useState } from 'react';

import { api } from '@/core/api';
import { loadKeyFileLocal, parseKeyFile, type KeyFile } from '@/core/crypto/keyfile';
import { errMsg } from '@/shared/lib/errors';
import { cx } from '@/shared/lib/cx';
import { Button, FileDropZone, Icon, PasswordField, Spinner, Text } from '@/shared/ui';

import { importKey, unlockStored } from '../owner-key';
import { useProgressLabel } from '../hooks/use-progress-label';
import s from '../key-gate.module.css';
import { type KeyFormProps } from './key-form.types';

export function KeyForm({ mode, title, note, needFile, onDone, then, onBusy, autoFocus = true, className }: KeyFormProps) {
  const req = { mode, note, needFile };
  const local = req.needFile ? null : loadKeyFileLocal();
  const [file, setFile] = useState<{ file: File; doc: KeyFile } | null>(null);
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const btn = useProgressLabel(req.mode === 'unlock' ? 'Unlock' : 'Use key');
  const [loading, setLoading] = useState(false);
  const busy = btn.busy || loading;
  const passRef = useRef<HTMLInputElement>(null);

  // Sending this phone's public key needs no passphrase; anything that
  // unlocks the private key (or checks a dropped file) does.
  const needPass = req.mode === 'unlock' || file !== null;
  const ready = (file !== null || local !== null) && (!needPass || pass !== '');

  const takeFile = (f: File): void => {
    void f.text().then((text) => {
      try {
        setFile({ file: f, doc: parseKeyFile(text) });
        setError(null);
        passRef.current?.focus();
      } catch (e) {
        setFile(null);
        setError(`${f.name}: ${errMsg(e)}`);
      }
    });
  };

  // Start in the passphrase when there is a key to unlock, else on the drop zone.
  const startInPass = local !== null && req.mode === 'unlock';
  useEffect(() => {
    if (autoFocus && startInPass) passRef.current?.focus();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (): Promise<void> => {
    if (!ready || busy) return;
    setError(null);
    onBusy?.(true);
    try {
      await btn.run(req.mode === 'unlock' ? 'unlocking' : 'checking', async (p) => {
        const doc = file ? await importKey(file.file, pass, p) : local;
        if (!doc) throw new Error('drop a .svykey key file');
        if (!file && req.mode === 'unlock') await unlockStored(pass, p);
        if (req.mode === 'payload') await api.setKey(doc.pub);
      });
      if (then) {
        setLoading(true);
        try {
          await then();
        } finally {
          setLoading(false);
        }
      }
      onDone(true);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      onBusy?.(false);
    }
  };

  const replaces = file && local && file.doc.kid !== local.kid;

  return (
    <form className={cx(s.form, className)} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className={s.head}>
        <Icon name="lock" />
        <strong>{title}</strong>
      </div>
      {req.note && <Text as="p" tone="caution" className={s.text}>{req.note}</Text>}
      {!req.note && req.mode === 'payload' && (
        <Text as="p" tone="muted" className={s.text}>The payload has no owner key, so it cannot seal a session.</Text>
      )}
      {local && !file && (
        <Text as="p" tone="muted" className={s.text}>
          {'Key on this phone: '}
          <code>{local.kid}</code>
        </Text>
      )}
      <FileDropZone accept=".svykey,application/json" onFile={takeFile} disabled={busy} filled={file !== null}
        autoFocus={autoFocus && !startInPass} aria-label="key file: drop a .svykey here or press to choose">
        {(over) => (
          <>
            <Icon name={file ? 'check' : 'upload'} className={file ? s.picked : undefined} />
            {file
              ? <span><strong>{file.file.name}</strong><br />{`key ${file.doc.kid}`}</span>
              : <span className={s.oneLine}>{over ? 'Drop the key file' : local ? 'Drop or choose another key' : 'Drop or choose a key file'}</span>}
          </>
        )}
      </FileDropZone>
      {!file && <Text as="p" tone="muted" className={s.hint}>Accepts a .svykey file.</Text>}
      {replaces && <Text as="p" tone="caution" className={s.text}>Replaces the key file on this phone.</Text>}
      {needPass && (local || file) && (
        <PasswordField ref={passRef} label="Passphrase" size="small" fullWidth autoComplete="current-password"
          value={pass} onChange={(e) => setPass(e.target.value)} disabled={busy} />
      )}
      {error && <Text as="p" tone="err" role="alert" className={s.text}>{error}</Text>}
      <div className={s.actions}>
        <Button size="small" disabled={busy} onClick={() => onDone(false)}>Cancel</Button>
        <Button size="small" type="submit" variant="primary" disabled={!ready || busy} aria-busy={busy}>
          {loading ? <><Spinner />loading</> : btn.label}
        </Button>
      </div>
    </form>
  );
}

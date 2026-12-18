// The owner-key popover (keyGate.ts): placed by Floating UI next to the
// button that asked, closed by Escape or a press outside it. Holds a drop
// zone for a .svykey (FileDropZone: drop or press to pick) and the
// passphrase. The private key only goes to memory and this phone's
// localStorage (encrypted), never to the payload (CLAUDE.md rule 2).
// KeyForm is also used inline (a locked #sessions/<id> page).

import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift, useDismiss, useFloating, useInteractions, useRole,
  useTransitionStatus,
} from '@floating-ui/react';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';

import { api } from '@/core/api';
import { loadKeyFileLocal, parseKeyFile, type KeyFile } from '@/core/crypto/keyfile';
import { errMsg } from '@/shared/lib/errors';
import { cx } from '@/shared/lib/cx';
import { Button, FileDropZone, Icon, PasswordField, popClass, popOrigin, popRowsClass, Text } from '@/shared/ui';
import { theme } from '@/theme';

import { gateState, onGate, settleGate, type GateMode, type GateRequest } from '../key-gate';
import { importKey, unlockStored } from '../owner-key';
import { useProgressLabel } from '../hooks/use-progress-label';
import s from '../key-gate.module.css';

const GAP = parseInt(theme.space[4], 10);
const EDGE = parseInt(theme.space[4], 10);

export function KeyGateHost() {
  const req = useSyncExternalStore(onGate, gateState);
  return req ? <KeyPopover key={req.id} req={req} /> : null;
}

function KeyPopover({ req }: { req: GateRequest }) {
  const { anchor } = req;
  const point = !(anchor instanceof Element);
  const { refs: { setFloating, setPositionReference }, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open) => { if (!open) settleGate(req.id, false); },
    // A clicked spot (clickAnchor) positions the popover; its element stays
    // the reference for dismissal (a press on it does not count as outside).
    elements: { reference: point ? (anchor.contextElement ?? null) : anchor },
    // A spot is a point: centre the popover under it.
    placement: req.placement ?? (point ? 'bottom' : 'bottom-end'),
    whileElementsMounted: autoUpdate,
    middleware: [offset(GAP), flip({ padding: EDGE }), shift({ padding: EDGE })],
  });
  useLayoutEffect(() => {
    if (point) setPositionReference(anchor);
  }, [point, anchor, setPositionReference]);
  const { getFloatingProps } = useInteractions([useDismiss(context), useRole(context, { role: 'dialog' })]);
  // Enter animation only: the store unmounts the popover when it settles.
  const { status } = useTransitionStatus(context, { duration: { open: theme.motion.popMs } });
  const title = req.mode === 'unlock' ? 'Unlock owner key' : 'Owner key for recording';

  return (
    <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
        <div ref={setFloating} style={{ ...floatingStyles, '--pop-origin': popOrigin(context.placement) } as CSSProperties}
          className={cx(s.panel, popClass)} data-status={status} aria-label={title} {...getFloatingProps()}>
          <KeyForm mode={req.mode} note={req.note} needFile={req.needFile} title={title} className={popRowsClass}
            onDone={(ok) => settleGate(req.id, ok)} />
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}

export interface KeyFormProps {
  mode: GateMode;
  title: string;
  /** Why it asks, shown above the fields (e.g. "sealed to another key"). */
  note?: string;
  /** Ignore the key on this phone: only a dropped file will do. */
  needFile?: boolean;
  /** true: the key is ready; false: Cancel. */
  onDone: (ok: boolean) => void;
  /** Focus the first field on mount (the popover does; an inline form opened by a button too). */
  autoFocus?: boolean;
  className?: string;
}

export function KeyForm({ mode, title, note, needFile, onDone, autoFocus = true, className }: KeyFormProps) {
  const req = { mode, note, needFile };
  const local = req.needFile ? null : loadKeyFileLocal();
  const [file, setFile] = useState<{ file: File; doc: KeyFile } | null>(null);
  const [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const btn = useProgressLabel(req.mode === 'unlock' ? 'Unlock' : 'Use key');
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
    if (!ready || btn.busy) return;
    setError(null);
    try {
      await btn.run(req.mode === 'unlock' ? 'unlocking' : 'checking', async (p) => {
        const doc = file ? await importKey(file.file, pass, p) : local;
        if (!doc) throw new Error('drop a .svykey key file');
        if (!file && req.mode === 'unlock') await unlockStored(pass, p);
        if (req.mode === 'payload') await api.setKey(doc.pub);
      });
      onDone(true);
    } catch (e) {
      setError(errMsg(e));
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
      <FileDropZone accept=".svykey,application/json" onFile={takeFile} disabled={btn.busy} filled={file !== null}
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
          value={pass} onChange={(e) => setPass(e.target.value)} />
      )}
      {error && <Text as="p" tone="err" role="alert" className={s.text}>{error}</Text>}
      <div className={s.actions}>
        <Button size="small" onClick={() => onDone(false)}>Cancel</Button>
        <Button size="small" type="submit" variant="primary" disabled={!ready || btn.busy}>{btn.label}</Button>
      </div>
    </form>
  );
}

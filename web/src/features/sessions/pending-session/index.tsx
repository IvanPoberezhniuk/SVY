// #sessions/<id> before the session is decrypted (a reload, a pasted link):
// the header line says why it is not shown yet, and the page body is a lock
// screen. With the owner key already unlocked the session opens by itself;
// otherwise "Unlock" shows the key form (passphrase or a dropped .svykey)
// in place, and a session sealed to another key asks for that key file.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { SessionInfo } from '@/core/api';
import { WrongKeyError } from '@/core/crypto/session';
import { onKeyChange, unlockedKey } from '@/core/keys';
import { KeyForm } from '@/features/owner-key';
import { errMsg } from '@/shared/lib/errors';
import { Button, Icon, Text, useIconMotion } from '@/shared/ui';

import s from './pending-session.module.css';

import { type Attempt } from './pending-session.types';

/** `openWith` fetches and decrypts with the unlocked key; on success the
 *  viewer replaces this page. It throws WrongKeyError for another owner's session. */
export function PendingBody({ si, openWith }: { si: SessionInfo; openWith: (si: SessionInfo) => Promise<void> }) {
  const key = useSyncExternalStore(onKeyChange, unlockedKey);
  const [attempt, setAttempt] = useState<Attempt>(null);
  const [form, setForm] = useState(false);
  const tried = useRef<unknown>(null);
  const spin = useIconMotion('spin');

  // A new key (unlocked here or anywhere else) gets a fresh try.
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setAttempt(null);
  }

  const run = async (): Promise<void> => {
    try {
      await openWith(si);
    } catch (e) {
      setAttempt(e instanceof WrongKeyError ? { wrong: e.message } : { error: errMsg(e) });
    }
  };

  useEffect(() => {
    if (!key || attempt !== null || tried.current === key) return;
    tried.current = key;
    void run();
    // run() reads only si and openWith, which do not change while this page is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  if (key && attempt === null) {
    return <div className={s.center}><Text tone="muted">decrypting…</Text></div>;
  }
  if (attempt && 'error' in attempt) {
    return (
      <div className={s.center}>
        <Text tone="err" role="alert" className={s.text}>{`Cannot open session #${si.id}: ${attempt.error}`}</Text>
        {/* The error stays while retrying; the arrows turn until the answer. */}
        <Button size="small" onClick={() => void spin.hold(run())}>
          <Icon key={spin.key} name="refresh" className={spin.className} />Retry
        </Button>
      </div>
    );
  }

  const wrong = attempt && 'wrong' in attempt ? attempt.wrong : null;
  return (
    <div className={s.center}>
      <Icon name="lock" className={s.lock} />
      <h3 className={s.heading}>{`Session #${si.id} is encrypted`}</h3>
      {form ? (
        <div className={s.form}>
          <KeyForm mode="unlock" title="Unlock owner key" note={wrong ?? undefined} needFile={wrong !== null}
            onDone={() => setForm(false)} />
        </div>
      ) : (
        <>
          <Text as="p" tone={wrong ? 'caution' : 'muted'} className={s.text}>
            {wrong ?? 'Unlock your owner key with its passphrase, or drop the .svykey file, to view it.'}
          </Text>
          <Button variant="primary" onClick={() => setForm(true)}>
            <Icon name="lock" />{wrong ? 'Use another key' : 'Unlock'}
          </Button>
        </>
      )}
    </div>
  );
}

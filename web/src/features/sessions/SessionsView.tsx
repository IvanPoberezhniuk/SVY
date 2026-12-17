// Sealed sessions: list, download, decrypt on the phone, view, export, delete.

import { useRef, useState } from 'react';

import { api, type SessionInfo } from '@/core/api';
import { openSession, parseHeader, WrongKeyError, type Session } from '@/core/crypto/session';
import { bytesStr } from '@/core/format';
import { unlockedKey } from '@/core/keys';
import { useKeyGate } from '@/features/owner-key';
import { download } from '@/shared/lib/download';
import { errMsg } from '@/shared/lib/errors';
import { Button, Card, FileButton, Icon, Row, Stack, Text, toast, useConfirm } from '@/shared/ui';

import { sessionFileName } from './sessionModel';
import { SessionViewer } from './SessionViewer';
import { useSessions } from './useSessions';
import s from './SessionsView.module.css';

export function SessionsView({ active }: { active: boolean }) {
  const { list, refresh } = useSessions(active);
  const [viewing, setViewing] = useState<{ title: string; session: Session } | null>(null);
  const gate = useKeyGate();
  const fileAnchor = useRef<HTMLSpanElement>(null);

  // `anchor`: the button pressed; the key popover opens next to it when the
  // key is locked, missing, or not the one the session is sealed to.
  const open = async (title: string, data: Uint8Array, anchor: HTMLElement | null): Promise<void> => {
    try {
      parseHeader(data);
    } catch (e) {
      toast(errMsg(e), 'err');
      return;
    }
    if (!anchor || !(await gate.unlock(anchor))) return;
    for (;;) {
      const key = unlockedKey();
      if (!key) return;
      try {
        setViewing({ title, session: openSession(data, key.priv) });
        return;
      } catch (e) {
        if (!(e instanceof WrongKeyError)) {
          toast(`cannot open: ${errMsg(e)}`, 'err');
          return;
        }
        if (!(await gate.unlock(anchor, { note: e.message, needFile: true }))) return;
      }
    }
  };

  const openFile = (f: File | undefined): void => {
    if (f) void f.arrayBuffer().then((b) => open(f.name, new Uint8Array(b), fileAnchor.current));
  };

  return (
    <div className={s.view}>
      <div className={s.page}>
        <Card title="Sessions" actions={(
          <Row className={s.actions}>
            <span ref={fileAnchor} className={s.anchor}>
              <FileButton iconOnly accept=".svy" aria-label="open a downloaded .svy file" onChange={(f) => openFile(f ?? undefined)}>
                <Icon name="upload" />
              </FileButton>
            </span>
            <Button iconOnly aria-label="refresh" onClick={() => void refresh()}>
              <Icon name="refresh" />
            </Button>
          </Row>
        )}>
          <Text as="p" tone="muted">Files on the payload are encrypted. They are decrypted here, on the phone, with your owner key.</Text>
          <div className={s.list}>
            {list.kind === 'unavailable' && <Text as="p" tone="muted">{list.reason}</Text>}
            {list.kind === 'error' && <Text as="p" tone="err">{`Cannot list sessions: ${list.message}`}</Text>}
            {list.kind === 'ok' && list.sessions.length === 0 && <Text as="p" tone="muted">No sessions on the payload.</Text>}
            {list.kind === 'ok' && list.sessions.map((si) => (
              <SessionRow key={si.id} info={si} onOpen={(d, at) => void open(sessionFileName(si.id), d, at)} onDeleted={() => void refresh()} />
            ))}
          </div>
        </Card>
      </div>
      {viewing && <SessionViewer title={viewing.title} session={viewing.session} onClose={() => setViewing(null)} />}
    </div>
  );
}

function SessionRow({ info, onOpen, onDeleted }: { info: SessionInfo; onOpen: (d: Uint8Array, anchor: HTMLElement) => void; onDeleted: () => void }) {
  const fetchBytes = (): Promise<Uint8Array<ArrayBuffer>> => api.sessionBytes(info.id, info.bytes);
  const fail = (e: unknown): void => toast(errMsg(e), 'err');
  const confirm = useConfirm();

  const remove = async (): Promise<void> => {
    if (!(await confirm({
      title: 'Delete session',
      message: `Delete session #${info.id} from the payload? Download it first if you need it.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    }))) return;
    api.deleteSession(info.id).then(() => {
      toast('deleted');
      onDeleted();
    }, fail);
  };

  return (
    <div className={s.row}>
      <Stack>
        <strong>{`#${info.id}`}</strong>
        <Text tone="muted">{`${bytesStr(info.bytes)}${info.open ? ' · recording' : ''}`}</Text>
      </Stack>
      <Row className={s.actions}>
        <span className={s.lock} role="img" aria-label="encrypted" title="encrypted">
          <Icon name="lock" />
        </span>
        <Button iconOnly aria-label="view" onClick={(e) => {
          const at = e.currentTarget;
          void fetchBytes().then((d) => onOpen(d, at), fail);
        }}>
          <Icon name="eye" />
        </Button>
        <Button iconOnly aria-label="download"
          onClick={() => void fetchBytes().then((d) => download(sessionFileName(info.id), d, 'application/octet-stream'), fail)}>
          <Icon name="download" />
        </Button>
        <Button iconOnly variant="danger" aria-label="delete" disabled={info.open} onClick={() => void remove()}>
          <Icon name="trash" />
        </Button>
      </Row>
    </div>
  );
}

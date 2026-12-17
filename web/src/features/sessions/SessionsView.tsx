// Sealed sessions: list, download, decrypt on the phone, view, export, delete.

import { useState } from 'react';

import { api, type SessionInfo } from '@/core/api';
import { openSession, parseHeader, WrongKeyError, type Session } from '@/core/crypto/session';
import { bytesStr } from '@/core/format';
import { unlockedKey } from '@/core/keys';
import { useEnsureUnlocked } from '@/features/owner-key';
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
  const ensureUnlocked = useEnsureUnlocked();

  const open = async (title: string, data: Uint8Array): Promise<void> => {
    try {
      parseHeader(data);
    } catch (e) {
      toast(errMsg(e), 'err');
      return;
    }
    if (!(await ensureUnlocked())) return;
    const key = unlockedKey();
    if (!key) return;
    try {
      setViewing({ title, session: openSession(data, key.priv) });
    } catch (e) {
      toast(e instanceof WrongKeyError ? e.message : `cannot open: ${errMsg(e)}`, 'err');
    }
  };

  const openFile = (f: File | undefined): void => {
    if (f) void f.arrayBuffer().then((b) => open(f.name, new Uint8Array(b)));
  };

  return (
    <div className={s.view}>
      <div className={s.page}>
        <Card title="Sessions" actions={<Button size="small" onClick={() => void refresh()}>Refresh</Button>}>
          <Text as="p" tone="muted">Files on the payload are encrypted. They are decrypted here, on the phone, with your owner key.</Text>
          <div className={s.list}>
            {list.kind === 'unavailable' && <Text as="p" tone="muted">{list.reason}</Text>}
            {list.kind === 'error' && <Text as="p" tone="err">{`Cannot list sessions: ${list.message}`}</Text>}
            {list.kind === 'ok' && list.sessions.length === 0 && <Text as="p" tone="muted">No sessions on the payload.</Text>}
            {list.kind === 'ok' && list.sessions.map((si) => (
              <SessionRow key={si.id} info={si} onOpen={(d) => void open(sessionFileName(si.id), d)} onDeleted={() => void refresh()} />
            ))}
          </div>
        </Card>
        <Card title="Open a downloaded file">
          <FileButton accept=".svy" aria-label="open a downloaded .svy file" onChange={(f) => openFile(f ?? undefined)}>
            <Icon name="folder" />
            Open .svy file
          </FileButton>
        </Card>
      </div>
      {viewing && <SessionViewer title={viewing.title} session={viewing.session} onClose={() => setViewing(null)} />}
    </div>
  );
}

function SessionRow({ info, onOpen, onDeleted }: { info: SessionInfo; onOpen: (d: Uint8Array) => void; onDeleted: () => void }) {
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
        <Button size="small" variant="primary" onClick={() => void fetchBytes().then(onOpen, fail)}>
          <Icon name="lock" />View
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

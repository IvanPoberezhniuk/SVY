import { type SessionInfo } from '@/core/api';
import { Text } from '@/shared/ui';
import { pendingMeta } from '@/features/sessions/session-model';
import { PendingBody } from '@/features/sessions/pending-session';
import { SessionPending } from '@/features/sessions/session-viewer';
import { type SessionList } from '@/features/sessions/hooks/use-sessions';

/** #sessions/<id> before it is decrypted: the reason in the header, the lock screen below. */
export function PendingPage({ id, list, onBack, openWith }: {
  id: number; list: SessionList; onBack: () => void; openWith: (si: SessionInfo) => Promise<void>;
}) {
  const meta = pendingMeta(list, id);
  const si = list.kind === 'ok' ? list.sessions.find((x) => x.id === id) : undefined;
  return (
    <SessionPending title={`Session #${id}`} onBack={onBack} meta={<Text tone={meta.tone}>{meta.text}</Text>}>
      {si && <PendingBody key={si.id} si={si} openWith={openWith} />}
    </SessionPending>
  );
}

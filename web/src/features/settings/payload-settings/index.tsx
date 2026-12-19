// Payload settings (GET/POST /api/config, USB only): the Scanning and
// Bluetooth cards and their save bar.

import { useQuery } from '@tanstack/react-query';

import { api } from '@/core/api';
import { useLink } from '@/store';
import { errMsg } from '@/shared/lib/errors';
import { Button, Card, CardSkeleton, Icon, Row, Text, useIconMotion } from '@/shared/ui';

import { PayloadForm } from './components/payload-form';

export function PayloadSettings() {
  const { full, link } = useLink();
  const q = useQuery({ queryKey: ['config', link], queryFn: api.config, enabled: full });
  const spin = useIconMotion('spin');
  const reload = (): Promise<unknown> => q.refetch();

  if (!full) {
    return (
      <Card title="Payload">
        <Text as="p" tone="muted">Connect over USB to view and change the scanner and Bluetooth settings.</Text>
      </Card>
    );
  }
  if (q.isError) {
    return (
      <Card title="Payload">
        <Text as="p" tone="err" role="alert">{`Cannot load the settings: ${errMsg(q.error)}`}</Text>
        {/* The error stays while retrying; the arrows turn until the answer. */}
        <Row>
          <Button onClick={() => void spin.hold(reload())}>
            <Icon key={spin.key} name="refresh" className={spin.className} />Retry
          </Button>
        </Row>
      </Card>
    );
  }
  if (!q.data) return <CardSkeleton height={420} />;
  return <PayloadForm key={JSON.stringify(q.data)} config={q.data} onSaved={() => void reload()} />;
}

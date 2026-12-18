// Payload config (GET/POST /api/config, USB only).

import { useState } from 'react';

import { api } from '@/core/api';
import { useLink, useOnLinkSettled } from '@/store';
import { errMsg } from '@/shared/lib/errors';
import { Card, Text } from '@/shared/ui';

import { type Load } from './config-card.types';
import { ConfigForm } from './components/config-form';

export function ConfigCard() {
  const { full } = useLink();
  const [state, setState] = useState<Load>({ kind: 'loading' });

  const load = (): void => {
    if (!full) return setState({ kind: 'usb_only' });
    api.config().then((config) => setState({ kind: 'ok', config }), (e) => setState({ kind: 'error', message: errMsg(e) }));
  };
  useOnLinkSettled(load);

  return (
    <Card title="Payload">
      {state.kind === 'usb_only' && <Text as="p" tone="muted">Settings need the USB connection.</Text>}
      {state.kind === 'loading' && <Text as="p" tone="muted">loading…</Text>}
      {state.kind === 'error' && <Text as="p" tone="err">{`Cannot load config: ${state.message}`}</Text>}
      {state.kind === 'ok' && <ConfigForm key={JSON.stringify(state.config)} config={state.config} onSaved={load} />}
    </Card>
  );
}

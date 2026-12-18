// Payload settings (GET/POST /api/config, USB only): the Scanning and
// Bluetooth cards and their save bar.

import { useState } from 'react';

import { api } from '@/core/api';
import { useLink, useOnLinkSettled } from '@/store';
import { errMsg } from '@/shared/lib/errors';
import { Button, Card, CardSkeleton, Icon, Row, Text, useIconMotion } from '@/shared/ui';

import { type Load } from './payload-settings.types';
import { PayloadForm } from './components/payload-form';

export function PayloadSettings() {
  const { full } = useLink();
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const spin = useIconMotion('spin');

  const load = async (): Promise<void> => {
    if (!full) return setState({ kind: 'usb_only' });
    await api.config().then((config) => setState({ kind: 'ok', config }), (e) => setState({ kind: 'error', message: errMsg(e) }));
  };
  useOnLinkSettled(() => void load());

  switch (state.kind) {
    case 'loading':
      return <CardSkeleton height={420} />;
    case 'usb_only':
      return (
        <Card title="Payload">
          <Text as="p" tone="muted">Connect over USB to view and change the scanner and Bluetooth settings.</Text>
        </Card>
      );
    case 'error':
      return (
        <Card title="Payload">
          <Text as="p" tone="err" role="alert">{`Cannot load the settings: ${state.message}`}</Text>
          {/* The error stays while retrying; the arrows turn until the answer. */}
          <Row>
            <Button onClick={() => void spin.hold(load())}>
              <Icon key={spin.key} name="refresh" className={spin.className} />Retry
            </Button>
          </Row>
        </Card>
      );
    case 'ok':
      return <PayloadForm key={JSON.stringify(state.config)} config={state.config} onSaved={() => void load()} />;
  }
}

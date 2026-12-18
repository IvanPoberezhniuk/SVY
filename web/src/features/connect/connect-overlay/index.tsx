// Shown over the whole app until a payload is connected and has sent its first status: one card per link.
// USB (Web Serial) gives the whole UI; Bluetooth gives live status, control
// and the AP table. Browsers only open the device picker from a click, so
// each card's title is the button (stretched over the whole card).

import { useState } from 'react';
import type { LinkKind } from '@/core/link/device';
import { store, useLink, useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Text } from '@/shared/ui';

import s from './connect-overlay.module.css';

import { type Focus, type LinkState } from './connect-overlay.types';
import { LinkOption } from './components/link-option';
import { BLE_OFF, USB_OFF } from './connect-overlay.constants';

export function ConnectOverlay() {
  const { link, error } = useLink();
  const status = useStatus();
  const [tried, setTried] = useState<LinkKind | null>(null);
  // Connected counts only once the payload has sent its first status: until
  // then the app behind would be all skeletons, so the picked card stays busy.
  const connecting = link === 'connecting' || (link !== 'down' && status === null);
  if (link !== 'down' && !connecting) return null;

  const go = (kind: LinkKind) => (): void => {
    setTried(kind);
    void store.connect(kind).catch(() => undefined);
  };
  const state = (kind: LinkKind): LinkState =>
    tried !== kind ? null : connecting ? { busy: true } : error ? { error } : null;
  // The picked card keeps its accent border. While it connects it slides to
  // the centre and the other card shrinks away; both come back on an error.
  // The dev mock link just fades both back.
  const picked = (kind: LinkKind): boolean => state(kind) !== null;
  const focus = (kind: LinkKind): Focus =>
    !connecting ? null : tried === 'mock' ? 'faded' : tried === kind ? 'center' : 'gone';

  return (
    <div className={s.overlay}>
      <div className={s.dialog} role="dialog" aria-labelledby="connect-title">
        {/* Follows the centred card, keeping to its left edge. */}
        <h2 id="connect-title" className={cx(s.heading, connecting && tried !== 'mock' && s.headingCentered)}>
          Connect to the payload
        </h2>
        <div className={s.options}>
          <LinkOption
            icon="usb"
            title="USB cable"
            summary="Full access"
            have={['Live map and AP table', 'Sessions: download and decrypt', 'Owner key, settings, device log']}
            footer="Use the board's UART port (CH343)."
            off={USB_OFF}
            state={state('usb')}
            busyElsewhere={connecting}
            selected={picked('usb')}
            focus={focus('usb')}
            onClick={go('usb')}
          />
          <LinkOption
            icon="bluetooth"
            title="Bluetooth"
            summary="Live view and control"
            have={['Live map and AP table', 'Start/stop scan and recording, mark']}
            lack={['Sessions and settings (USB only)']}
            steps={[
              <>Press <kbd className={s.kbd}>BOOT</kbd> on the board. The LED blinks magenta.</>,
              <>Pick the payload, pair with passkey <code className={s.code}>246810</code> (default).</>,
            ]}
            footer="Bluetooth is off while the payload scans and turns off again after 3 min unused."
            off={BLE_OFF}
            state={state('ble')}
            busyElsewhere={connecting}
            selected={picked('ble')}
            focus={focus('ble')}
            onClick={go('ble')}
          />
        </div>
        {tried === 'mock' && error && <Text as="p" tone="err" role="alert">{error}</Text>}
        {import.meta.env.DEV && (
          <button type="button" className={s.mock} onClick={go('mock')}>use mock device (dev)</button>
        )}
      </div>
    </div>
  );
}

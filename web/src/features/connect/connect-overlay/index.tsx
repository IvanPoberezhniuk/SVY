// Shown over the whole app until a payload is connected and has sent its first status: one card per link.
// USB (Web Serial) gives the whole UI; Bluetooth gives live status, control
// and the AP table. Browsers only open the device picker from a click, so
// each card's title is the button (stretched over the whole card).

import { useState, type ReactNode } from 'react';

import { bleSupported } from '@/core/link/ble';
import type { LinkKind } from '@/core/link/device';
import { serialSupported } from '@/core/link/serial';
import { store, useLink, useStatus } from '@/store';
import { cx } from '@/shared/lib/cx';
import { Dots, Icon, Text, type IconName } from '@/shared/ui';

import s from './connect-overlay.module.css';

const secure = window.isSecureContext;
const USB_OFF = !secure ? 'Needs HTTPS or localhost.' : serialSupported() ? null : 'Needs Chrome or Edge on a computer.';
const BLE_OFF = !secure
  ? 'Needs HTTPS or localhost.'
  : bleSupported() ? null : 'Needs Chrome on Android or a computer. iPhone browsers have no Web Bluetooth.';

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

type LinkState = { busy: true } | { error: string } | null;
/** While a link connects: the picked card is centred, the other is gone
 *  (both faded while the dev mock connects). */
type Focus = 'center' | 'gone' | 'faded' | null;

interface OptionProps {
  icon: IconName;
  title: string;
  summary: string;
  have: string[];
  lack?: string[];
  steps?: ReactNode[];
  footer: string;
  /** Why this link cannot be used in this browser, or null. */
  off: string | null;
  state: LinkState;
  busyElsewhere: boolean;
  /** The card the user picked (accent border kept). */
  selected: boolean;
  focus: Focus;
  onClick: () => void;
}

function LinkOption({ icon, title, summary, have, lack = [], steps = [], footer, off, state, busyElsewhere, selected, focus, onClick }: OptionProps) {
  const id = `link-${icon}`;
  const gone = focus === 'gone';
  return (
    // The slot does the move (slide, shrink, collapse); the card inside keeps its own look.
    <div className={cx(s.slot, focus !== null && s[focus])} inert={gone} aria-hidden={gone || undefined}>
      <article className={cx(s.option, off !== null && s.disabled, selected && s.selected)}>
        <div className={s.head}>
          <span className={s.icon}><Icon name={icon} /></span>
          <button
            type="button"
            className={s.title}
            disabled={off !== null || busyElsewhere}
            aria-busy={state !== null && 'busy' in state}
            aria-describedby={id}
            onClick={onClick}
          >
            {title}
          </button>
        </div>
        <div id={id} className={s.content}>
          <p className={s.summary}>{summary}</p>
          <ul className={s.features}>
            {have.map((f) => <li key={f}><Icon name="check" /><span>{f}</span></li>)}
            {lack.map((f) => <li key={f} className={s.lack}><Icon name="x" /><span>{f}</span></li>)}
          </ul>
          {steps.length > 0 && (
            <ol className={s.steps}>
              {steps.map((st, i) => <li key={i}>{st}</li>)}
            </ol>
          )}
          <p className={s.footer}>{footer}</p>
        </div>
        {off !== null && <Text as="p" tone="caution" className={s.status}>{off}</Text>}
        {/* "connecting…" is always laid out and only made visible (opacity), so
            picking a card never changes its height or shifts the centred dialog. */}
        {off === null && (
          state !== null && 'error' in state
            ? <Text as="p" tone="err" role="alert" className={s.status}>{state.error}</Text>
            : (
              <Text as="p" aria-live="polite" aria-hidden={state === null} className={cx(s.status, s.busy, state === null && s.hidden)}>
                connecting<Dots />
              </Text>
            )
        )}
      </article>
    </div>
  );
}

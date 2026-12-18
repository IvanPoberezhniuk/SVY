// Timeline of what changed during the connection (link up/down, GPS fix,
// satellite count, time, scanner, recording, errors), newest first. Built in
// the browser from consecutive statuses, so it works over BLE too.

import { useLive, store } from '@/store';
import { Button, Card, Icon, Text, toneClass, useIconMotion } from '@/shared/ui';

import { clock } from '../hooks/use-now';
import s from '../status.module.css';

export function EventsCard() {
  const events = useLive(['events'], (st) => st.events);
  const shake = useIconMotion('shake');
  return (
    <Card
      title="Events"
      actions={(
        <Button iconOnly variant="danger" aria-label="clear events" title="Clear events" disabled={events.length === 0}
          onClick={() => { shake.play(); store.clearEvents(); }}>
          <Icon key={shake.key} name="trash" className={shake.className} />
        </Button>
      )}
    >
      {events.length === 0
        ? <Text as="p" tone="muted">Nothing yet. Connect the payload.</Text>
        : (
          <ol className={s.events}>
            {[...events].reverse().map((e, i) => (
              <li key={events.length - i}>
                <span className={s.time}>{clock(e.t)}</span>
                <span className={toneClass(e.tone)}>{e.text}</span>
              </li>
            ))}
          </ol>
        )}
    </Card>
  );
}

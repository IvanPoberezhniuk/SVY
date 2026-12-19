// Timeline of what changed during the connection (link up/down, GPS fix,
// satellite count, time, scanner, recording, errors), newest at the bottom
// like a terminal; follows it unless the user scrolled up. Built in the
// browser from consecutive statuses, so it works over BLE too.

import { useLive, store } from '@/store';
import { useStickToBottom } from '@/shared/hooks/use-stick-to-bottom';
import { Button, Count, Icon, Text, toneClass, useIconMotion } from '@/shared/ui';

import { FoldCard } from '../fold-card';
import { type Fold } from '../fold-card/fold-card.types';

import { clock } from '../hooks/use-now';
import s from '../status.module.css';

import { alignArrows } from './events-card.helpers';

export function EventsCard({ fold }: { fold: Fold }) {
  const events = useLive(['events'], (st) => st.events);
  const tail = useStickToBottom<HTMLOListElement>();
  const shake = useIconMotion('shake');
  const texts = alignArrows(events.map((e) => e.text));
  const errors = events.filter((e) => e.tone === 'err').length;
  return (
    <FoldCard
      title="Events"
      fold={fold}
      summary={(
        <>
          <Count>{events.length}</Count>
          {errors > 0 && <>{' · '}<Text tone="err">{errors} {errors === 1 ? 'error' : 'errors'}</Text></>}
        </>
      )}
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
          <ol className={s.events} {...tail}>
            {events.map((e, i) => (
              <li key={i}>
                <span className={s.time}>{clock(e.t)}</span>
                <span className={toneClass(e.tone)}>{texts[i]}</span>
              </li>
            ))}
          </ol>
        )}
    </FoldCard>
  );
}

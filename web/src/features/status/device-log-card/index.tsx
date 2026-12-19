// Device log lines (EVT_LOG over USB): filter, pause, copy, save, clear.
// Errors and warnings are coloured by their ESP-IDF level letter. Sticks to
// the bottom unless the user scrolled up. Values are padded into columns on
// screen only: filter, copy and save use the lines as the device sent them.

import { useState } from 'react';

import { fileStamp } from '@/core/format';
import { store, useLink, useLive } from '@/store';
import { useStickToBottom } from '@/shared/hooks/use-stick-to-bottom';
import { download } from '@/shared/lib/download';
import {
  Button, copyText, Count, doneClass, Icon, SearchField, Text, toneClass, useDoneMark, useIconMotion,
} from '@/shared/ui';

import { FoldCard } from '../fold-card';
import { type Fold } from '../fold-card/fold-card.types';
import s from '../status.module.css';

import { alignLines, lineTone } from './device-log-card.helpers';

export function DeviceLogCard({ fold }: { fold: Fold }) {
  const { full } = useLink();
  const live = useLive(['log'], (st) => st.log);
  const [frozen, setFrozen] = useState<string[] | null>(null);
  const [filter, setFilter] = useState('');
  const tail = useStickToBottom<HTMLPreElement>();
  const copied = useDoneMark();
  const saved = useDoneMark();
  const shake = useIconMotion('shake');

  const all = frozen ?? live;
  const f = filter.trim().toLowerCase();
  const lines = f ? all.filter((l) => l.toLowerCase().includes(f)) : all;

  const copy = (): void => {
    void copyText(lines.join('\n'), `copied ${lines.length} lines`).then((ok) => ok && copied.mark());
  };
  const save = (): void => {
    download(`svy-log-${fileStamp()}.txt`, `${all.join('\n')}\n`, 'text/plain');
    saved.mark();
  };

  return (
    <FoldCard
      title="Device log"
      fold={fold}
      summary={full ? <Count>{all.length}</Count> : 'USB only'}
      actions={(
        <div className={s.actions}>
          <Button iconOnly aria-label={frozen ? 'resume' : 'pause'} title={frozen ? 'Resume' : 'Pause'} aria-pressed={!!frozen}
            onClick={() => setFrozen(frozen ? null : [...live])}>
            <Icon name={frozen ? 'play' : 'pause'} />
          </Button>
          <Button iconOnly aria-label="copy" title="Copy" onClick={copy} disabled={lines.length === 0}>
            {copied.done ? <Icon name="check" className={doneClass} /> : <Icon name="copy" />}
          </Button>
          <Button iconOnly aria-label="save" title="Save to file" onClick={save} disabled={all.length === 0}>
            {saved.done ? <Icon name="check" className={doneClass} /> : <Icon name="download" />}
          </Button>
          <Button iconOnly variant="danger" aria-label="clear" title="Clear" onClick={() => { shake.play(); store.clearLog(); setFrozen(null); }} disabled={all.length === 0}>
            <Icon key={shake.key} name="trash" className={shake.className} />
          </Button>
        </div>
      )}
    >
      {!full && <Text as="p" tone="muted">The log comes over USB only.</Text>}
      <SearchField
        fullWidth
        className={s.filter}
        placeholder="filter, e.g. gps, scan, E ("
        aria-label="filter log lines"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <pre className={s.log} {...tail}>
        {alignLines(lines).map((l, i) => <div key={i} className={toneClass(lineTone(l))}>{l}</div>)}
      </pre>
    </FoldCard>
  );
}

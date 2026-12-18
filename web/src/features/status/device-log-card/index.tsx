// Device log lines (EVT_LOG over USB): filter, pause, copy, save, clear.
// Errors and warnings are coloured by their ESP-IDF level letter. Sticks to
// the bottom unless the user scrolled up.

import { useLayoutEffect, useRef, useState } from 'react';

import { store, useLink, useLive } from '@/store';
import { download } from '@/shared/lib/download';
import {
  Button, Card, doneClass, InputAdornment, Icon, Text, TextField, toast, toneClass, useDoneMark, useIconMotion,
} from '@/shared/ui';

import s from '../status.module.css';

import { lineTone } from './device-log-card.helpers';

export function DeviceLogCard() {
  const { full } = useLink();
  const live = useLive(['log'], (st) => st.log);
  // store.log is mutated in place: the revision tells when it changed.
  const rev = useLive(['log'], (st) => st.rev('log'));
  const [frozen, setFrozen] = useState<string[] | null>(null);
  const [filter, setFilter] = useState('');
  const pre = useRef<HTMLPreElement>(null);
  const atBottom = useRef(true);
  const copied = useDoneMark();
  const saved = useDoneMark();
  const shake = useIconMotion('shake');

  const all = frozen ?? live;
  const f = filter.trim().toLowerCase();
  const lines = f ? all.filter((l) => l.toLowerCase().includes(f)) : all;

  useLayoutEffect(() => {
    const el = pre.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [lines, rev]);

  const copy = (): void => {
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      copied.mark();
      toast(`copied ${lines.length} lines`);
    }, () => toast('copy failed', 'err'));
  };
  const save = (): void => {
    download(`svy-log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`, `${all.join('\n')}\n`, 'text/plain');
    saved.mark();
  };

  return (
    <Card
      title="Device log"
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
      <TextField
        type="search"
        size="small"
        fullWidth
        className={s.filter}
        placeholder="filter, e.g. gps, scan, E ("
        aria-label="filter log lines"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        startAdornment={<InputAdornment position="start"><Icon name="search" /></InputAdornment>}
      />
      <pre
        ref={pre}
        className={s.log}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
        }}
      >
        {lines.map((l, i) => <div key={i} className={toneClass(lineTone(l))}>{l}</div>)}
      </pre>
    </Card>
  );
}

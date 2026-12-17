// Device log lines (EVT_LOG over USB). Sticks to the bottom unless the user
// scrolled up.

import { useLayoutEffect, useRef } from 'react';

import { useLink, useLive } from '@/store';
import { Card, Text } from '@/shared/ui';

import s from './Settings.module.css';

export function DeviceLogCard() {
  const { full } = useLink();
  const text = useLive(['log'], (st) => st.log.join('\n'));
  const count = useLive(['log'], (st) => st.log.length);
  const pre = useRef<HTMLPreElement>(null);
  const atBottom = useRef(true);

  useLayoutEffect(() => {
    const el = pre.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [text]);

  return (
    <Card title="Device log">
      <Text as="p" tone="muted">
        {full ? `Last ${count} lines from the payload (sent over USB while connected).` : 'The log comes over USB only.'}
      </Text>
      <pre
        ref={pre}
        className={s.log}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
        }}
      >
        {text}
      </pre>
    </Card>
  );
}

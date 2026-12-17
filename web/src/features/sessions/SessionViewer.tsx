// Full-screen sheet over the sessions list: decrypted session on a map and
// in the AP table, with exports. Map above table below md, side by side from md.

import { useMemo, useState } from 'react';

import type { Session } from '@/core/crypto/session';
import { utcStr } from '@/core/format';
import { EXPORTERS, type ExportFormat } from '@/core/survey/export';
import { ApTable } from '@/features/ap-table';
import { SvyMap } from '@/features/map';
import { download } from '@/shared/lib/download';
import { Button, Icon, Row, Stack, Text } from '@/shared/ui';

import { sessionMapData, STATE_TEXT } from './sessionModel';
import s from './SessionViewer.module.css';

const EXPORT_BUTTONS: [ExportFormat, string][] = [['csv', 'CSV'], ['geojson', 'GeoJSON'], ['kml', 'KML'], ['wigle', 'WiGLE']];

export function SessionViewer({ title, session, onClose }: { title: string; session: Session; onClose: () => void }) {
  const data = useMemo(() => sessionMapData(session), [session]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tone, text] = STATE_TEXT[session.state];
  const h = session.header;

  const exp = (f: ExportFormat) => (): void => {
    const e = EXPORTERS[f];
    download(title.replace('.svy', `.${e.ext}`), e.fn(session.records), e.mime);
  };

  return (
    <div className={s.viewer}>
      <div className={s.top}>
        <Stack>
          <strong>{title}</strong>
          <Text tone={tone}>{text + (session.detail ? ` (${session.detail})` : '')}</Text>
          <Text tone="muted">
            {`session ${h.sessionId} · ${session.records.length} records · ${data.aps.length} APs · ${session.chunks} chunks · `}
            {h.createdUnix ? `created ${utcStr(h.createdUnix)}` : 'started before GPS time'}
          </Text>
        </Stack>
        <Button iconOnly aria-label="close" onClick={onClose}><Icon name="x" /></Button>
      </div>
      <Row>
        {EXPORT_BUTTONS.map(([f, label]) => <Button key={f} size="small" onClick={exp(f)}>{label}</Button>)}
      </Row>
      <div className={s.body}>
        <SvyMap variant="panel" data={data} selected={selected} onPick={setSelected} />
        <ApTable bounded className={s.table} rows={data.aps} selected={selected} onPick={setSelected} throttleMs={0} />
      </div>
    </div>
  );
}

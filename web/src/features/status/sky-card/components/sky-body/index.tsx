import { countBySystem, FIX_MODE, type Sky } from '@/core/gnss';
import { cx } from '@/shared/lib/cx';
import { KeyValue, Text, type KvItem } from '@/shared/ui';
import { SkyPlot } from '@/features/status/sky-plot';
import { cnoTone } from '@/features/status/sky-style';
import s from '@/features/status/sky.module.css';

import { countTracked, countUsed, dop } from '../../sky-card.helpers';
import { SatTable } from '../sat-table';

export function SkyBody({ sky }: { sky: Sky }) {
  if (!sky.seen) {
    return (
      <Text as="p" tone="warn">
        No GSV/GSA sentences from the GPS yet. If NMEA is arriving, the module may have them switched off.
      </Text>
    );
  }
  const tracked = countTracked(sky);
  const used = countUsed(sky);
  const best = sky.sats.reduce((m, x) => Math.max(m, x.cno), 0);
  const stale = sky.ageMs !== null && sky.ageMs > 3000;
  const items: KvItem[] = [
    {
      k: 'In view / tracked / used',
      v: `${sky.sats.length} / ${tracked} / ${used}`,
      tone: used >= 4 ? 'ok' : tracked > 0 ? 'warn' : 'err',
    },
    { k: 'Strongest signal', v: best > 0 ? `${best} dB-Hz` : 'none', tone: cnoTone(best) },
    { k: 'Fix mode', v: FIX_MODE[sky.fixMode] ?? String(sky.fixMode), tone: sky.fixMode === 3 ? 'ok' : sky.fixMode === 2 ? 'warn' : 'caution' },
    { k: 'PDOP / HDOP / VDOP', v: `${dop(sky.pdop)} / ${dop(sky.hdop)} / ${dop(sky.vdop)}` },
  ];
  if (stale) items.push({ k: 'Updated', v: `${((sky.ageMs ?? 0) / 1000).toFixed(0)} s ago`, tone: 'caution' });
  if (sky.dropped > 0) items.push({ k: 'Not shown', v: `${sky.dropped} (table full)`, tone: 'caution' });

  return (
    <>
      <div className={s.layout}>
        <div className={cx(s.panel, s.top)}>
          <SkyPlot sats={sky.sats} />
          <div className={s.side}>
            <KeyValue items={items} wrap="normal" />
            <table className={s.systems}>
              <thead><tr><th>System</th><th>view</th><th>trk</th><th>used</th></tr></thead>
              <tbody>
                {countBySystem(sky.sats).map((c) => (
                  <tr key={c.system}><td>{c.system}</td><td>{c.inView}</td><td>{c.tracked}</td><td>{c.used}</td></tr>
                ))}
              </tbody>
            </table>
            <Text as="p" tone="muted" className={s.legend}>
              Dot: filled = used in fix, ring = tracked. Colour: green ≥ 35, yellow ≥ 25, orange &lt; 25 dB-Hz, grey = no signal.
            </Text>
          </div>
        </div>
        {sky.sats.length > 0 && <SatTable sats={sky.sats} />}
      </div>
    </>
  );
}

import { bytesStr, durationStr } from '@/core/format';
import { useLink, useStatus } from '@/store';
import { Card, KeyValue, type KvItem } from '@/shared/ui';

export function DeviceInfoCard() {
  const s = useStatus();
  const { link, name } = useLink();
  if (!s) return <Card title="Device" />;

  const items: KvItem[] = s.partial
    ? [
        { k: 'Connection', v: `BLE · ${name}` },
        { k: 'Details', v: 'Connect over USB for firmware, memory, GPS and scan statistics.' },
      ]
    : [
        { k: 'Firmware', v: s.fw },
        { k: 'Uptime', v: durationStr(s.uptime_ms) },
        { k: 'Heap / PSRAM free', v: `${bytesStr(s.heap_free)} / ${bytesStr(s.psram_free)}` },
        { k: 'GPS UTC', v: s.gps.utc ?? 'not yet' },
        { k: 'NMEA ok / errors / overflows', v: `${s.gps.sentences} / ${s.gps.errors} / ${s.gps.overflows}` },
        { k: 'Scan sweeps / sightings', v: `${s.scan.sweeps} / ${s.scan.obs} (last sweep ${s.scan.last_sweep_ms} ms)` },
        { k: 'Scan errors / overflows', v: `${s.scan.errors} / ${s.scan.overflow}` },
        { k: 'Survey', v: `${s.survey.aps} / ${s.survey.capacity} APs, ${s.survey.dropped} dropped` },
        { k: 'Storage', v: `${bytesStr(s.storage.used)} of ${bytesStr(s.storage.total)}` },
        { k: 'Connection', v: `${link.toUpperCase()} · ${name}` },
        { k: 'USB link frames / errors', v: `${s.link.rx_frames} / ${s.link.rx_errors}` },
        { k: 'Bluetooth', v: s.ble.on ? (s.ble.connected ? 'connected' : 'advertising') : 'off' },
      ];
  return (
    <Card title="Device">
      <KeyValue items={items} />
    </Card>
  );
}

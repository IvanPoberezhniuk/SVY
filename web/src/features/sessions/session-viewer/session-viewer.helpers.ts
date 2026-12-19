import type { SvyRecord } from '@/core/crypto/record';
import { EXPORTERS, type ExportPart } from '@/core/survey/export';
import { vendorOf } from '@/core/survey/oui';
import { surveyReport, type ReportInput } from '@/core/survey/report';
import { download } from '@/shared/lib/download';
import type { MenuAction } from '@/shared/ui';
import { theme } from '@/theme';

import { EXPORTS } from './session-viewer.constants';

/** The Download menu: the data formats and the report. Files are built on
 *  the click, not before. */
export function downloadItems({ base, records, parts, report }: {
  /** File name without its extension. */
  base: string;
  records: () => SvyRecord[];
  /** Merged survey: which records come from which session. */
  parts?: ExportPart[];
  report: Pick<ReportInput, 'title' | 'parts' | 'skipped'>;
}): MenuAction[] {
  return [
    {
      key: 'report', label: 'Printable report', hint: 'web page: summary, map, AP list; open it and print (Ctrl+P)',
      onSelect: () => download(`${base}-report.html`, surveyReport({
        ...report, vendorOf, colors: theme.report, generatedUnix: Math.floor(Date.now() / 1000),
      }), 'text/html'),
    },
    ...EXPORTS.map(([f, label, hint]) => ({
      key: f, label, hint,
      onSelect: () => {
        const e = EXPORTERS[f];
        download(`${base}.${e.ext}`, e.fn(records(), parts), e.mime);
      },
    })),
  ];
}

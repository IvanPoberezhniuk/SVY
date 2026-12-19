import { bytesStr, utcDateStr, utcStr, utcTimeStr } from '@/core/format';
import { clickAnchor } from '@/features/owner-key';
import { cx } from '@/shared/lib/cx';
import { Button, Checkbox, Icon, ProgressRing, TableCell, TableRow, Text } from '@/shared/ui';
import { statusWord } from '@/features/sessions/session-table';

import s from '../../sessions-view.module.css';
import { type RowProps } from './session-row.types';
import { stopClick } from '../../sessions-view.helpers';
import { KeyCell } from '../key-cell';

export function SessionRow({ info, localKid, checked, busy, progress, onToggle, onView, onDownload, onCancelDownload, onDelete }: RowProps) {
  return (
    <TableRow selected={checked} onClick={(e) => onView(clickAnchor(e))}>
      <TableCell align="left" className={s.check} onClick={stopClick}>
        <Checkbox aria-label={`select session #${info.id}`} checked={checked} onChange={onToggle} />
      </TableCell>
      <TableCell align="left"><strong>{info.id}</strong></TableCell>
      <TableCell align="left" muted={!info.created} title={info.created === 0 ? 'started before GPS time' : undefined}>
        {info.created ? <DateText unixS={info.created} /> : '—'}
      </TableCell>
      <TableCell align="left" muted={!info.created} title={info.created ? utcStr(info.created) : undefined}>
        {info.created ? utcTimeStr(info.created) : '—'}
      </TableCell>
      {/* "47.4KB": no space, the column is tight on phones. Phones have no
          status column: the recording session shows a REC chip here instead
          (its size is still growing). */}
      <TableCell>
        <span className={info.open ? s.sizeWhileRec : undefined}>{bytesStr(info.bytes).replace(' ', '')}</span>
        {info.open && <span className={s.recChip} title="recording now">REC</span>}
      </TableCell>
      <KeyCell kid={info.kid} localKid={localKid} />
      <TableCell align="left" className={s.colStatus}>
        <Text tone={info.open ? 'warn' : undefined} className={cx(s.status, !info.open && s.sealed)}>
          <Icon name={info.open ? 'record' : 'lock'} />
          {statusWord(info)}
        </Text>
      </TableCell>
      <TableCell className={s.actionsCell} onClick={stopClick}>
        <span className={s.rowActions}>
          <Button iconOnly size="small" className={s.viewBtn} aria-label={`view session #${info.id}`} disabled={busy}
            onClick={(e) => onView(e.currentTarget)}>
            <Icon name="eye" />
          </Button>
          {/* While this file comes (~91 KB/s over USB) its percent takes the
              icon's place, and a press cancels. In a bulk job it only shows
              the percent: the selection bar has the cancel button. */}
          {progress === undefined ? (
            <Button iconOnly size="small" aria-label={`download session #${info.id}`} disabled={busy} onClick={onDownload}>
              <Icon name="download" />
            </Button>
          ) : busy ? (
            <ProgressRing pct={progress} tone="ok" className={s.rowRing} label={`session #${info.id} progress`} />
          ) : (
            <Button iconOnly size="small" className={s.rowRingBtn} title="Cancel download"
              aria-label={`cancel download of session #${info.id}, ${progress}%`} onClick={onCancelDownload}>
              <ProgressRing pct={progress} tone="ok" className={s.rowRing} />
            </Button>
          )}
          <Button iconOnly size="small" variant="danger" aria-label={`delete session #${info.id}`}
            disabled={busy || info.open} title={info.open ? 'Stop recording first' : undefined} onClick={onDelete}>
            <Icon name="trash" />
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}

/** `YYYY.MM.DD` with the dots pulled in: in the mono font each takes a full
 *  digit cell, so the date reads tighter without losing the year. */
function DateText({ unixS }: { unixS: number }) {
  const [y, m, d] = utcDateStr(unixS).split('-');
  return (
    <span aria-label={utcDateStr(unixS)}>
      {y}<span className={s.dateSep}>.</span>{m}<span className={s.dateSep}>.</span>{d}
    </span>
  );
}

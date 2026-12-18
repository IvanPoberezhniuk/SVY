import { useState } from 'react';

import { bytesStr, utcStr } from '@/core/format';
import { clickAnchor } from '@/features/owner-key';
import { Button, Checkbox, Icon, Spinner, TableCell, TableRow, Text } from '@/shared/ui';
import { statusWord } from '@/features/sessions/session-table';

import s from '../../sessions-view.module.css';
import { type RowProps } from './session-row.types';
import { stopClick } from '../../sessions-view.helpers';
import { KeyCell } from '../key-cell';

export function SessionRow({ info, localKid, checked, busy, onToggle, onView, onDownload, onDelete }: RowProps) {
  // Fetching this file (~91 KB/s over USB): a spinner in place of the icon.
  const [loading, setLoading] = useState(false);
  const fetchFile = (): void => {
    setLoading(true);
    void onDownload().finally(() => setLoading(false));
  };
  return (
    <TableRow selected={checked} onClick={(e) => onView(clickAnchor(e))}>
      <TableCell align="left" className={s.check} onClick={stopClick}>
        <Checkbox aria-label={`select session #${info.id}`} checked={checked} onChange={onToggle} />
      </TableCell>
      <TableCell align="left"><strong>{`#${info.id}`}</strong></TableCell>
      <TableCell align="left" muted={!info.created} title={info.created === 0 ? 'started before GPS time' : undefined}>
        {info.created ? utcStr(info.created) : '—'}
      </TableCell>
      <TableCell>{bytesStr(info.bytes)}</TableCell>
      <KeyCell kid={info.kid} localKid={localKid} />
      <TableCell align="left">
        {info.open
          ? <Text tone="warn">recording</Text>
          : (
            <span className={s.sealed}>
              <Icon name="lock" />
              {statusWord(info)}
            </span>
          )}
      </TableCell>
      <TableCell className={s.actionsCell} onClick={stopClick}>
        <span className={s.rowActions}>
          <Button iconOnly size="small" aria-label={`view session #${info.id}`} disabled={busy}
            onClick={(e) => onView(e.currentTarget)}>
            <Icon name="eye" />
          </Button>
          <Button iconOnly size="small" aria-label={`download session #${info.id}`} disabled={busy || loading}
            aria-busy={loading} onClick={fetchFile}>
            {loading ? <Spinner className={s.rowSpinner} /> : <Icon name="download" />}
          </Button>
          <Button iconOnly size="small" variant="danger" aria-label={`delete session #${info.id}`}
            disabled={busy || info.open} title={info.open ? 'Stop recording first' : undefined} onClick={onDelete}>
            <Icon name="trash" />
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}

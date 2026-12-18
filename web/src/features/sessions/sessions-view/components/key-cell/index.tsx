import { TableCell, Text } from '@/shared/ui';

import s from '../../sessions-view.module.css';

/** "yours" when the file is sealed to the key file on this phone; otherwise
 *  the start of the key id (full id in the tooltip). */
export function KeyCell({ kid, localKid }: { kid: string | null | undefined; localKid: string | null }) {
  if (kid === undefined) return <TableCell align="left" className={s.colKey} muted>—</TableCell>;
  if (kid === null) return <TableCell align="left" className={s.colKey} muted title="header unreadable">?</TableCell>;
  if (kid === localKid) {
    return <TableCell align="left" className={s.colKey} title={`key ${kid}`}><Text tone="ok">yours</Text></TableCell>;
  }
  return (
    <TableCell align="left" className={s.colKey} muted
      title={`sealed to key ${kid}${localKid ? `; this phone has ${localKid}` : '; no key file on this phone'}`}>
      {kid.slice(0, 8)}
    </TableCell>
  );
}

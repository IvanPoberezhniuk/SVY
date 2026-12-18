// Sealed sessions: a table to search, sort and select; download (one file or
// a zip of the selection), decrypt on the phone, view, export, delete.

import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';

import { api, type SessionInfo } from '@/core/api';
import { loadKeyFileLocal } from '@/core/crypto/keyfile';
import { openSession, parseHeader, WrongKeyError, type Session } from '@/core/crypto/session';
import { bytesStr, utcStr } from '@/core/format';
import { unlockedKey } from '@/core/keys';
import { clickAnchor, useKeyGate, type GateAnchor } from '@/features/owner-key';
import { useTabBar } from '@/shared/hooks/use-chrome';
import { sessionIdFromHash, useHash } from '@/shared/hooks/use-hash';
import { download } from '@/shared/lib/download';
import { errMsg } from '@/shared/lib/errors';
import { zipStore, type ZipEntry } from '@/shared/lib/zip';
import {
  Button, Card, Checkbox, FileButton, Icon, InputAdornment, ProgressRing, Row, Table, TableBody, TableCell,
  TableContainer, TableEmptyRow, TableHead, TableRow, Text, TextField, toast, useConfirm,
} from '@/shared/ui';

import { pendingMeta, sessionFileName } from '../session-model';
import { filterSort, firstDesc, loadView, saveView, selectionState, statusWord, type SortKey, type TableView } from '../session-table';
import { PendingBody } from '../pending-session';
import { SessionPending, SessionViewer } from '../session-viewer';
import { useSessions, type SessionList } from '../hooks/use-sessions';
import s from './sessions-view.module.css';

const NONE: SessionInfo[] = [];
const COLS = 7;
const BIN = 'application/octet-stream';

const stopClick = (e: MouseEvent): void => e.stopPropagation();

/** Local time, for the zip name: svy-sessions-20261218-1432.zip */
function stamp(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

const ABOUT = 'Files on the payload are encrypted. They are decrypted here, on the phone, with your owner key.';

const idList = (xs: SessionInfo[]): string => xs.map((x) => `#${x.id}`).join(', ');

interface Busy { verb: string; done: number; total: number; pct: number }

export function SessionsView({ active }: { active: boolean }) {
  const { list, refresh } = useSessions(active);
  // `id`: the device session (its URL is #sessions/<id>); null for a local .svy file.
  const [viewing, setViewing] = useState<{ id: number | null; title: string; session: Session } | null>(null);
  const routeId = sessionIdFromHash(useHash());
  // True when this tab added the #sessions/<id> history entry, so Back can pop it.
  const pushed = useRef(false);
  const [view, setView] = useState<TableView>(loadView);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const [busy, setBusy] = useState<Busy | null>(null);
  const cancel = useRef(false);
  const gate = useKeyGate();
  const confirm = useConfirm();
  const fileAnchor = useRef<HTMLSpanElement>(null);

  const sessions = list.kind === 'ok' ? list.sessions : NONE;
  const rows = useMemo(() => filterSort(sessions, view.query, view.key, view.desc), [sessions, view]);
  // Ids of sessions gone since (deleted elsewhere) may linger in `selected`;
  // everything reads the selection through `picked`, so they do no harm.
  const picked = sessions.filter((si) => selected.has(si.id));
  const headState = selectionState(selected, rows);
  const localKid = loadKeyFileLocal()?.kid ?? null;

  useEffect(() => saveView(view), [view]);

  // Esc clears the selection, unless a dialog, the viewer or a bulk job owns the moment.
  const canClear = active && !busy && !viewing && selected.size > 0;
  useEffect(() => {
    if (!canClear) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], [role="dialog"]')) return;
      setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canClear]);

  const fail = (e: unknown): void => toast(errMsg(e), 'err');
  const fetchBytes = (si: SessionInfo): Promise<Uint8Array<ArrayBuffer>> => api.sessionBytes(si.id, si.bytes);

  // `anchor`: the button pressed, or the clicked spot on a row; the key
  // popover opens there when the key is locked, missing, or not the one the
  // session is sealed to.
  const open = async (id: number | null, title: string, data: Uint8Array, anchor: GateAnchor | null): Promise<void> => {
    try {
      parseHeader(data);
    } catch (e) {
      toast(errMsg(e), 'err');
      return;
    }
    if (!anchor || !(await gate.unlock(anchor))) return;
    for (;;) {
      const key = unlockedKey();
      if (!key) return;
      try {
        const session = openSession(data, key.priv);
        // URL first: the render below closes a device session whose id is not in the URL.
        if (id !== null && sessionIdFromHash(location.hash) !== id) {
          pushed.current = true;
          location.hash = `#sessions/${id}`;
        }
        setViewing({ id, title, session });
        return;
      } catch (e) {
        if (!(e instanceof WrongKeyError)) {
          toast(`cannot open: ${errMsg(e)}`, 'err');
          return;
        }
        if (!(await gate.unlock(anchor, { note: e.message, needFile: true }))) return;
      }
    }
  };

  const openFile = (f: File | undefined): void => {
    if (f) void f.arrayBuffer().then((b) => open(null, f.name, new Uint8Array(b), fileAnchor.current));
  };

  // The locked #sessions/<id> page: its URL is already set, and it shows its
  // own key form, so no popover; errors go back to it.
  const openDevice = async (si: SessionInfo): Promise<void> => {
    const data = await fetchBytes(si);
    parseHeader(data);
    const key = unlockedKey();
    if (!key) throw new Error('the owner key is locked');
    setViewing({ id: si.id, title: sessionFileName(si.id), session: openSession(data, key.priv) });
  };

  const viewSession = (si: SessionInfo, anchor: GateAnchor): void => {
    if (busy) return;
    void fetchBytes(si).then((d) => open(si.id, sessionFileName(si.id), d, anchor), fail);
  };

  // Browser Back, the Sessions tab or another link left #sessions/<id>: close
  // that session (adjusted during render). A local file (id null) is closed
  // only by its back button.
  if (viewing && viewing.id !== null && viewing.id !== routeId) setViewing(null);
  useEffect(() => {
    if (routeId === null) pushed.current = false;
  }, [routeId]);

  const back = (): void => {
    if (viewing?.id == null && routeId === null) {
      setViewing(null);
    } else if (pushed.current) {
      history.back();
    } else {
      location.replace('#sessions');
    }
  };

  const sortBy = (key: SortKey): void =>
    setView((v) => (v.key === key ? { ...v, desc: !v.desc } : { ...v, key, desc: firstDesc(key) }));

  const toggle = (id: number): void =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Select-all works on the shown (searched) rows only; rows hidden by the
  // search keep their state.
  const toggleShown = (): void =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (headState === 'all') rows.forEach((si) => next.delete(si.id));
      else rows.forEach((si) => next.add(si.id));
      return next;
    });

  // One file at a time: the USB link is serial (~91 KB/s). Cancel takes
  // effect between files.
  const downloadSelected = async (): Promise<void> => {
    const pick = [...picked].sort((a, b) => a.id - b.id);
    const totalBytes = pick.reduce((n, si) => n + si.bytes, 0) || 1;
    const files: ZipEntry[] = [];
    const failed: string[] = [];
    let doneBytes = 0;
    cancel.current = false;
    for (const [i, si] of pick.entries()) {
      if (cancel.current) break;
      setBusy({ verb: 'Downloading', done: i, total: pick.length, pct: (doneBytes / totalBytes) * 100 });
      try {
        const data = await fetchBytes(si);
        files.push({ name: sessionFileName(si.id), data, date: si.created ? new Date(si.created * 1000) : undefined });
      } catch (e) {
        failed.push(`#${si.id}: ${errMsg(e)}`);
      }
      doneBytes += si.bytes;
    }
    setBusy(null);
    if (cancel.current) {
      toast('download cancelled');
      return;
    }
    const only = files.length === 1 && pick.length === 1 ? files[0] : undefined;
    if (only) download(only.name, only.data, BIN);
    else if (files.length > 0) download(`svy-sessions-${stamp()}.zip`, zipStore(files), 'application/zip');
    if (failed.length > 0) toast(`${failed.length} not downloaded: ${failed.join('; ')}`, 'err');
  };

  const remove = async (pick: SessionInfo[]): Promise<void> => {
    const skip = pick.filter((si) => si.open);
    const del = pick.filter((si) => !si.open);
    if (del.length === 0) {
      toast('a recording session cannot be deleted; stop recording first', 'err');
      return;
    }
    const what = del.length === 1 ? `session #${del[0]!.id}` : `${del.length} sessions (${idList(del)})`;
    if (!(await confirm({
      title: del.length === 1 ? 'Delete session' : `Delete ${del.length} sessions`,
      message: `Delete ${what} from the payload? Download first if you need them.`
        + (skip.length > 0 ? ` ${idList(skip)} is recording and stays.` : ''),
      confirmLabel: 'Delete',
      tone: 'danger',
    }))) return;
    const failed: string[] = [];
    const gone: number[] = [];
    for (const [i, si] of del.entries()) {
      if (del.length > 1) setBusy({ verb: 'Deleting', done: i, total: del.length, pct: (i / del.length) * 100 });
      try {
        await api.deleteSession(si.id);
        gone.push(si.id);
      } catch (e) {
        failed.push(`#${si.id}: ${errMsg(e)}`);
      }
    }
    setBusy(null);
    setSelected((prev) => new Set([...prev].filter((id) => !gone.includes(id))));
    await refresh();
    if (failed.length > 0) toast(`deleted ${gone.length}, ${failed.length} failed (${failed.join('; ')})`, 'err');
    else toast(gone.length === 1 ? 'deleted' : `deleted ${gone.length}`);
  };

  const sortCell = (key: SortKey, label: string, opts: { left?: boolean; className?: string } = {}) => (
    <TableCell align={opts.left ? 'left' : 'right'} className={opts.className}
      sortDirection={view.key === key && (view.desc ? 'desc' : 'asc')} onSort={() => sortBy(key)}>
      {label}
    </TableCell>
  );

  return (
    <div className={s.view}>
      <div className={s.page}>
        <Card title={(
          <span className={s.title}>
            Sessions
            <span className={s.about} role="img" aria-label={ABOUT} title={ABOUT}><Icon name="info" /></span>
          </span>
        )} actions={(
          <Row className={s.actions}>
            <span ref={fileAnchor} className={s.anchor}>
              <FileButton iconOnly accept=".svy" aria-label="open a downloaded .svy file" onChange={(f) => openFile(f ?? undefined)}>
                <Icon name="upload" />
              </FileButton>
            </span>
            <Button iconOnly aria-label="refresh" disabled={!!busy} onClick={() => void refresh()}>
              <Icon name="refresh" />
            </Button>
          </Row>
        )}>
          {list.kind === 'unavailable' && <Text as="p" tone="muted">{list.reason}</Text>}
          {list.kind === 'error' && <Text as="p" tone="err">{`Cannot list sessions: ${list.message}`}</Text>}
          {list.kind === 'ok' && (
            <>
              <div className={s.bar}>
                <TextField
                  type="search"
                  size="small"
                  className={s.search}
                  placeholder="search # / date / key / status"
                  aria-label="search sessions"
                  value={view.query}
                  onChange={(e) => setView((v) => ({ ...v, query: e.target.value }))}
                  startAdornment={<InputAdornment position="start"><Icon name="search" /></InputAdornment>}
                />
                <Text tone="muted" className={s.count}>
                  {rows.length === sessions.length ? `${sessions.length} sessions` : `${rows.length} / ${sessions.length}`}
                </Text>
              </div>
              <TableContainer className={s.scroll}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell align="left" className={s.check}>
                        <Checkbox aria-label="select all shown sessions" disabled={rows.length === 0}
                          checked={headState === 'all'} indeterminate={headState === 'some'} onChange={toggleShown} />
                      </TableCell>
                      {sortCell('id', '#', { left: true })}
                      {sortCell('created', 'Created (UTC)', { left: true })}
                      {sortCell('bytes', 'Size')}
                      {sortCell('key', 'Key', { left: true, className: s.colKey })}
                      {sortCell('status', 'Status', { left: true })}
                      <TableCell><span className={s.srOnly}>actions</span></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((si) => (
                      <SessionRow key={si.id} info={si} localKid={localKid} checked={selected.has(si.id)} busy={!!busy}
                        onToggle={() => toggle(si.id)} onView={(at) => viewSession(si, at)}
                        onDownload={() => void fetchBytes(si).then((d) => download(sessionFileName(si.id), d, BIN), fail)}
                        onDelete={() => void remove([si])} />
                    ))}
                    {rows.length === 0 && (
                      <TableEmptyRow colSpan={COLS}>
                        {sessions.length === 0 ? 'No sessions on the payload.' : 'No sessions match the search.'}
                      </TableEmptyRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </Card>
      </div>
      {active && (busy || picked.length > 0) && (
        <SelectionBar picked={picked} busy={busy} onDownload={() => void downloadSelected()} onDelete={() => void remove(picked)}
          onCancel={() => { cancel.current = true; }} onClear={() => setSelected(new Set())} />
      )}
      {viewing && <SessionViewer title={viewing.title} session={viewing.session} active={active} onBack={back} />}
      {routeId !== null && viewing?.id !== routeId && (
        <PendingPage id={routeId} list={list} onBack={back} openWith={openDevice} />
      )}
    </div>
  );
}

/** #sessions/<id> before it is decrypted: the reason in the header, the lock screen below. */
function PendingPage({ id, list, onBack, openWith }: {
  id: number; list: SessionList; onBack: () => void; openWith: (si: SessionInfo) => Promise<void>;
}) {
  const meta = pendingMeta(list, id);
  const si = list.kind === 'ok' ? list.sessions.find((x) => x.id === id) : undefined;
  return (
    <SessionPending title={`Session #${id}`} onBack={onBack} meta={<Text tone={meta.tone}>{meta.text}</Text>}>
      {si && <PendingBody key={si.id} si={si} openWith={openWith} />}
    </SessionPending>
  );
}

interface RowProps {
  info: SessionInfo;
  localKid: string | null;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onView: (anchor: GateAnchor) => void;
  onDownload: () => void;
  onDelete: () => void;
}

function SessionRow({ info, localKid, checked, busy, onToggle, onView, onDownload, onDelete }: RowProps) {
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
          <Button iconOnly size="small" aria-label={`download session #${info.id}`} disabled={busy} onClick={onDownload}>
            <Icon name="download" />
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

/** "yours" when the file is sealed to the key file on this phone; otherwise
 *  the start of the key id (full id in the tooltip). */
function KeyCell({ kid, localKid }: { kid: string | null | undefined; localKid: string | null }) {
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

interface BarProps {
  picked: SessionInfo[];
  busy: Busy | null;
  onDownload: () => void;
  onDelete: () => void;
  onCancel: () => void;
  onClear: () => void;
}

/** Selection actions laid exactly over the bottom tab bar (portalled into
 *  it), so they take the tabs' place instead of adding a second island.
 *  Rendered only while this page is shown and something is selected or a
 *  bulk job runs. */
function SelectionBar({ picked, busy, onDownload, onDelete, onCancel, onClear }: BarProps) {
  const tabBar = useTabBar();
  if (!tabBar) return null;
  const allRecording = picked.every((si) => si.open);
  const many = picked.length > 1;
  return createPortal(
    <div className={s.selBar} role="toolbar" aria-label="selected sessions" data-covers-tabs>
      {busy ? (
        <>
          <ProgressRing pct={busy.pct} tone="ok" label={`${busy.verb} progress`} />
          <Text role="status">{`${busy.verb} ${busy.done + 1} of ${busy.total}`}</Text>
          {busy.verb === 'Downloading' && (
            <Button iconOnly aria-label="cancel download" title="Cancel download" onClick={onCancel}>
              <Icon name="x" />
            </Button>
          )}
        </>
      ) : (
        <>
          <Button iconOnly aria-label="clear selection" title="Clear selection (Esc)" onClick={onClear}>
            <Icon name="x" />
          </Button>
          <Text className={s.selCount}>{`${picked.length} selected`}</Text>
          <Button iconOnly aria-label={many ? 'download selected as zip' : 'download selected'}
            title={many ? 'Download as .zip' : 'Download'} onClick={onDownload}>
            <Icon name="download" />
          </Button>
          <Button iconOnly variant="danger" aria-label="delete selected" disabled={allRecording}
            title={allRecording ? 'Stop recording first' : 'Delete'} onClick={onDelete}>
            <Icon name="trash" />
          </Button>
        </>
      )}
    </div>,
    tabBar,
  );
}

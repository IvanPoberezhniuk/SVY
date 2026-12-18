// Sealed sessions: a table to search, sort and select; download (one file or
// a zip of the selection), decrypt on the phone, view, export, delete.

import { useEffect, useMemo, useRef, useState } from 'react';

import { api, type SessionInfo } from '@/core/api';
import { loadKeyFileLocal } from '@/core/crypto/keyfile';
import { openSession, parseHeader, WrongKeyError, type Session } from '@/core/crypto/session';
import { unlockedKey } from '@/core/keys';
import { useKeyGate, type GateAnchor } from '@/features/owner-key';
import { sessionIdFromHash, useHash } from '@/shared/hooks/use-hash';
import { download } from '@/shared/lib/download';
import { errMsg } from '@/shared/lib/errors';
import { zipStore, type ZipEntry } from '@/shared/lib/zip';
import {
  Button, Card, Checkbox, FileButton, Icon, InputAdornment, ModalBackdrop, Row, Table, TableBody, TableCell, TableContainer,
  TableEmptyRow, TableHead, TableRow, Text, TextField, toast, useConfirm, useIconMotion,
} from '@/shared/ui';

import { sessionFileName } from '../session-model';
import {
  filterSort, firstDesc, loadView, saveView, selectionState, type SortKey, type TableView,
} from '../session-table';
import { SessionViewer } from '../session-viewer';
import { useSessions } from '../hooks/use-sessions';
import s from './sessions-view.module.css';

import { type Busy } from './sessions-view.types';
import { ABOUT, BIN, COLS, NONE } from './sessions-view.constants';
import { idList, stamp } from './sessions-view.helpers';
import { SessionRow } from './components/session-row';
import { SelectionBar } from './components/selection-bar';
import { PendingPage } from './components/pending-page';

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
  const opening = useRef(false);
  const gate = useKeyGate();
  const confirm = useConfirm();
  const fileAnchor = useRef<HTMLSpanElement>(null);
  const spin = useIconMotion('spin');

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

  // The key popover opens at once; the session is fetched only after Unlock
  // (the popover shows a loader meanwhile), or right away when the key is
  // already unlocked. A second click while one is opening is ignored, so it
  // cannot cancel a running fetch.
  const viewSession = (si: SessionInfo, anchor: GateAnchor): void => {
    if (busy || opening.current) return;
    opening.current = true;
    const got: { data?: Uint8Array<ArrayBuffer> } = {};
    void (async () => {
      const ok = await gate.unlock(anchor, { then: async () => { got.data = await fetchBytes(si); } });
      if (ok && got.data) await open(si.id, sessionFileName(si.id), got.data, anchor);
    })().catch(fail).finally(() => { opening.current = false; });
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

  // The viewer / locked page is a modal: rendered outside the list's scroll
  // box (so it cannot scroll away) over a backdrop, with the list inert.
  const modalOpen = !!viewing || routeId !== null;

  return (
    <>
      <div className={s.view} inert={modalOpen}>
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
              <Button iconOnly aria-label="refresh" disabled={!!busy} onClick={() => void spin.hold(refresh())}>
                <Icon key={spin.key} name="refresh" className={spin.className} />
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
                          onDownload={() => fetchBytes(si).then((d) => download(sessionFileName(si.id), d, BIN), fail)}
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
        {active && !modalOpen && (busy || picked.length > 0) && (
          <SelectionBar picked={picked} busy={busy} onDownload={() => void downloadSelected()} onDelete={() => void remove(picked)}
            onCancel={() => { cancel.current = true; }} onClear={() => setSelected(new Set())} />
        )}
      </div>
      {modalOpen && <ModalBackdrop />}
      {viewing && <SessionViewer title={viewing.title} session={viewing.session} active={active} onBack={back} />}
      {routeId !== null && viewing?.id !== routeId && (
        <PendingPage id={routeId} list={list} onBack={back} openWith={openDevice} />
      )}
    </>
  );
}

// Sealed sessions: a table to search, sort and select; download (one file or
// a zip of the selection), decrypt on the phone, view (one, or several merged
// into one survey), export, delete.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

import { api, type SessionInfo } from '@/core/api';
import { fileStamp } from '@/core/format';
import { loadKeyFileLocal } from '@/core/crypto/keyfile';
import { openSession, parseHeader, WrongKeyError, type Session } from '@/core/crypto/session';
import { unlockedKey } from '@/core/keys';
import { buildSurvey, openPart, type Survey, type SurveyPart, type SurveySkip } from '@/core/survey/merge';
import { useKeyGate, type GateAnchor } from '@/features/owner-key';
import { sessionIdFromHash, useHash } from '@/shared/hooks/use-hash';
import { download } from '@/shared/lib/download';
import { errMsg } from '@/shared/lib/errors';
import { zipStore, type ZipEntry } from '@/shared/lib/zip';
import {
  Button, Card, Checkbox, Count, FileButton, Icon, ModalBackdrop, Row, SearchField, sortCellProps, Spinner, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Text, useConfirm, useIconMotion, useToast,
} from '@/shared/ui';

import { sessionFileName, skippedText } from '../session-model';
import { filterSort, firstDesc, selectionState, type SortKey } from '../session-table';
import { SessionViewer, SurveyViewer } from '../session-viewer';
import { useSessions } from '../hooks/use-sessions';
import { useTableView } from '../hooks/use-table-view';
import s from './sessions-view.module.css';

import { type Busy } from './sessions-view.types';
import { BIN, NONE, TIME_NOTE } from './sessions-view.constants';
import { idList } from './sessions-view.helpers';
import { SessionRow } from './components/session-row';
import { SelectionBar } from './components/selection-bar';
import { PendingPage } from './components/pending-page';

export function SessionsView({ active }: { active: boolean }) {
  const { list, fetching, refresh } = useSessions(active);
  // `id`: the device session (its URL is #sessions/<id>); null for a local .svy file.
  const [viewing, setViewing] = useState<{ id: number | null; title: string; session: Session } | null>(null);
  // Several sessions as one survey. It has no URL: it is closed by its back
  // button, or by opening a #sessions/<id> link.
  const [survey, setSurvey] = useState<Survey | null>(null);
  const routeId = sessionIdFromHash(useHash());
  // True when this tab added the #sessions/<id> history entry, so Back can pop it.
  const pushed = useRef(false);
  const [view, setView] = useTableView();
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const [busy, setBusy] = useState<Busy | null>(null);
  const cancel = useRef<AbortController | null>(null);
  // Session id -> % received, for every file being fetched or waiting its turn.
  const [fetched, setFetched] = useState<ReadonlyMap<number, number>>(() => new Map());
  const rowCancel = useRef(new Map<number, AbortController>());
  const opening = useRef(false);
  const gate = useKeyGate();
  const confirm = useConfirm();
  const toast = useToast();
  const fileAnchor = useRef<HTMLSpanElement>(null);
  const spin = useIconMotion('spin');

  const sessions = list.kind === 'ok' ? list.sessions : NONE;
  const rows = useMemo(() => filterSort(sessions, view.query, view.key, view.desc), [sessions, view]);
  // Ids of sessions gone since (deleted elsewhere) may linger in `selected`;
  // everything reads the selection through `picked`, so they do no harm.
  const picked = sessions.filter((si) => selected.has(si.id));
  const headState = selectionState(selected, rows);
  const localKid = loadKeyFileLocal()?.kid ?? null;

  // Esc clears the selection, unless a dialog, the viewer or a bulk job owns the moment.
  const canClear = active && !busy && !viewing && !survey && selected.size > 0;
  useHotkeys('esc', () => setSelected(new Set()), {
    enabled: canClear,
    enableOnFormTags: true,
    ignoreEventWhen: (e) => e.defaultPrevented || !!document.querySelector('dialog[open], [role="dialog"]'),
  });

  const fetchBytes = (si: SessionInfo): Promise<Uint8Array<ArrayBuffer>> => api.sessionBytes(si.id, si.bytes);

  // `anchor`: the button pressed, or the clicked spot on a row; the key
  // popover opens there when the key is locked, missing, or not the one the
  // session is sealed to.
  const open = async (id: number | null, title: string, data: Uint8Array, anchor: GateAnchor | null): Promise<void> => {
    try {
      parseHeader(data);
    } catch (e) {
      toast.error(e);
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
          toast.error(e, 'cannot open');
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
    })().catch((e: unknown) => toast.error(e)).finally(() => { opening.current = false; });
  };

  // Browser Back, the Sessions tab or another link left #sessions/<id>: close
  // that session (adjusted during render). A local file (id null) is closed
  // only by its back button.
  if (viewing && viewing.id !== null && viewing.id !== routeId) setViewing(null);
  if (survey && routeId !== null) setSurvey(null);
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

  // Progress over the whole selection, moving within a file too. Whole
  // percents only, so a transfer renders at most 100 times.
  const showProgress = (verb: Busy['verb'], done: number, total: number, part: number): void => {
    const pct = Math.min(100, Math.floor(part * 100));
    setBusy((b) => (b && b.verb === verb && b.done === done && b.pct === pct ? b : { verb, done, total, pct }));
  };

  // The same per row: each row's own percent, next to the total in the bar.
  const showRow = (si: SessionInfo, bytes: number): void => {
    const pct = Math.min(100, Math.floor((bytes / (si.bytes || 1)) * 100));
    setFetched((m) => (m.get(si.id) === pct ? m : new Map(m).set(si.id, pct)));
  };
  const clearRows = (list: SessionInfo[]): void =>
    setFetched((m) => new Map([...m].filter(([id]) => !list.some((si) => si.id === id))));

  // A row's download button. While the file comes, the same button cancels it.
  const downloadOne = async (si: SessionInfo): Promise<void> => {
    if (rowCancel.current.has(si.id)) return;
    const abort = new AbortController();
    rowCancel.current.set(si.id, abort);
    showRow(si, 0);
    try {
      const data = await api.sessionBytes(si.id, si.bytes, { signal: abort.signal, onProgress: (n) => showRow(si, n) });
      download(sessionFileName(si.id), data, BIN);
      toast.success(`session #${si.id} downloaded`);
    } catch (e) {
      if (abort.signal.aborted) toast.info('download cancelled');
      else toast.error(e);
    } finally {
      rowCancel.current.delete(si.id);
      clearRows([si]);
    }
  };

  // One file at a time: the USB link is serial (~91 KB/s). Cancel takes
  // effect at once, also in the middle of a file.
  const downloadSelected = async (): Promise<void> => {
    const pick = [...picked].sort((a, b) => a.id - b.id);
    const totalBytes = pick.reduce((n, si) => n + si.bytes, 0) || 1;
    const files: ZipEntry[] = [];
    const failed: string[] = [];
    let doneBytes = 0;
    const { signal } = (cancel.current = new AbortController());
    pick.forEach((si) => showRow(si, 0));
    for (const [i, si] of pick.entries()) {
      const progress = (n: number): void => {
        showProgress('Downloading', i, pick.length, (doneBytes + n) / totalBytes);
        showRow(si, n);
      };
      progress(0);
      try {
        const data = await api.sessionBytes(si.id, si.bytes, { signal, onProgress: progress });
        files.push({ name: sessionFileName(si.id), data, date: si.created ? new Date(si.created * 1000) : undefined });
      } catch (e) {
        failed.push(`#${si.id}: ${errMsg(e)}`);
      }
      if (signal.aborted) break;
      doneBytes += si.bytes;
    }
    setBusy(null);
    clearRows(pick);
    if (signal.aborted) {
      toast.info('download cancelled');
      return;
    }
    const only = files.length === 1 && pick.length === 1 ? files[0] : undefined;
    if (only) download(only.name, only.data, BIN);
    else if (files.length > 0) download(`svy-sessions-${fileStamp()}.zip`, zipStore(files), 'application/zip');
    if (files.length > 0) toast.success(`${files.length} ${files.length === 1 ? 'session' : 'sessions'} downloaded`);
    if (failed.length > 0) toast[files.length > 0 ? 'warn' : 'error'](`${failed.length} not downloaded: ${failed.join('; ')}`);
  };

  // Fetch and decrypt the selection one by one. What cannot be read is left
  // out and named in the viewer; nothing readable means no viewer.
  const openTogether = async (anchor: GateAnchor): Promise<void> => {
    const pick = [...picked].sort((a, b) => a.id - b.id);
    if (busy || opening.current) return;
    opening.current = true;
    try {
      if (!(await gate.unlock(anchor))) return;
      const key = unlockedKey();
      if (!key) return;
      const totalBytes = pick.reduce((n, si) => n + si.bytes, 0) || 1;
      const got: (SurveyPart | SurveySkip)[] = [];
      let doneBytes = 0;
      const { signal } = (cancel.current = new AbortController());
      pick.forEach((si) => showRow(si, 0));
      for (const [i, si] of pick.entries()) {
        const progress = (n: number): void => {
          showProgress('Opening', i, pick.length, (doneBytes + n) / totalBytes);
          showRow(si, n);
        };
        progress(0);
        try {
          const data = await api.sessionBytes(si.id, si.bytes, { signal, onProgress: progress });
          got.push(openPart(si.id, data, key.priv));
        } catch (e) {
          got.push({ id: si.id, reason: errMsg(e) });
        }
        if (signal.aborted) break;
        doneBytes += si.bytes;
      }
      if (signal.aborted) {
        toast.info('cancelled');
        return;
      }
      const merged = buildSurvey(got);
      if (merged.parts.length === 0) toast.error(`no session could be opened: ${skippedText(merged).join('; ')}`);
      else setSurvey(merged);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
      clearRows(pick);
      opening.current = false;
    }
  };

  const remove = async (pick: SessionInfo[]): Promise<void> => {
    const skip = pick.filter((si) => si.open);
    const del = pick.filter((si) => !si.open);
    if (del.length === 0) {
      toast.warn('a recording session cannot be deleted; stop recording first');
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
    if (failed.length > 0) toast[gone.length > 0 ? 'warn' : 'error'](`deleted ${gone.length}, ${failed.length} failed (${failed.join('; ')})`);
    else toast.success(gone.length === 1 ? 'deleted' : `deleted ${gone.length}`);
  };

  const sortCell = (key: SortKey, label: string, opts: { left?: boolean; className?: string } = {}) => (
    <TableCell align={opts.left ? 'left' : 'right'} className={opts.className} {...sortCellProps(view, key, setView, firstDesc(key))}>
      {label}
    </TableCell>
  );

  // The viewer / locked page is a modal: rendered outside the list's scroll
  // box (so it cannot scroll away) over a backdrop, with the list inert.
  const modalOpen = !!viewing || !!survey || routeId !== null;

  return (
    <>
      <div className={s.view} inert={modalOpen}>
        <div className={s.page}>
          <Card className={s.card} title="Sessions" actions={(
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
            {(list.kind === 'ok' || list.kind === 'loading') && (
              <>
                <div className={s.bar}>
                  <SearchField
                    className={s.search}
                    placeholder="search # / date / key / status"
                    aria-label="search sessions"
                    value={view.query}
                    onChange={(e) => setView((v) => ({ ...v, query: e.target.value }))}
                  />
                  <Count className={s.count}>
                    {fetching && <Spinner className={s.countSpinner} />}
                    {list.kind === 'loading' ? 'loading…'
                      : rows.length === sessions.length ? `${sessions.length} sessions` : `${rows.length} / ${sessions.length}`}
                  </Count>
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
                        {sortCell('created', 'Date', { left: true })}
                        <TableCell align="left" title={TIME_NOTE}>Time</TableCell>
                        {sortCell('bytes', 'Size')}
                        {sortCell('key', 'Key', { left: true, className: s.colKey })}
                        {sortCell('status', 'Status', { left: true, className: s.colStatus })}
                        <TableCell><span className={s.srOnly}>actions</span></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rows.map((si) => (
                        <SessionRow key={si.id} info={si} localKid={localKid} checked={selected.has(si.id)} busy={!!busy}
                          onToggle={() => toggle(si.id)} onView={(at) => viewSession(si, at)}
                          progress={fetched.get(si.id)}
                          onDownload={() => void downloadOne(si)}
                          onCancelDownload={() => rowCancel.current.get(si.id)?.abort()}
                          onDelete={() => void remove([si])} />
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                {/* Below the rows: an empty table keeps its height, and its
                    note (or the loader while the payload answers) sits in the middle. */}
                {rows.length === 0 && (
                  <div className={s.fill} role="status" aria-live="polite">
                    {list.kind === 'loading'
                      ? <><Spinner className={s.fillSpinner} />Loading sessions from the payload…</>
                      : sessions.length === 0 ? 'No sessions on the payload.' : 'No sessions match the search.'}
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
        {active && !modalOpen && (busy || picked.length > 0) && (
          <SelectionBar picked={picked} busy={busy} onMerge={(at) => void openTogether(at)} onDownload={() => void downloadSelected()} onDelete={() => void remove(picked)}
            onCancel={() => cancel.current?.abort()} onClear={() => setSelected(new Set())} />
        )}
      </div>
      {modalOpen && <ModalBackdrop />}
      {viewing && <SessionViewer title={viewing.title} session={viewing.session} active={active} onBack={back} />}
      {survey && routeId === null && <SurveyViewer survey={survey} onBack={() => setSurvey(null)} />}
      {routeId !== null && viewing?.id !== routeId && (
        <PendingPage id={routeId} list={list} onBack={back} openWith={openDevice} />
      )}
    </>
  );
}

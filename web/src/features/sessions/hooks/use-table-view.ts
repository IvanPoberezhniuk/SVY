// The sessions table's search and sort: kept in sessionStorage, so they
// survive tab switches and reloads (this browser tab only).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { safeStorage } from '@/shared/lib/safe-storage';

import { DEFAULT_VIEW, parseView, type TableView } from '../session-table';

const useViewStore = create<TableView>()(
  persist(() => DEFAULT_VIEW, {
    name: 'svy.sessions.view',
    storage: safeStorage(parseView, (v) => JSON.stringify(v), () => sessionStorage),
  }),
);

function setView(update: (prev: TableView) => TableView): void {
  useViewStore.setState(update(useViewStore.getState()), true);
}

export function useTableView(): [TableView, typeof setView] {
  return [useViewStore(), setView];
}

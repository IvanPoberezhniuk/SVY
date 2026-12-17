// Hash router (#live, #status, #sessions, #settings): works on any static host.

import { useSyncExternalStore } from 'react';

import { DEFAULT_ROUTE, ROUTES, type RouteId } from './routes';

const subscribe = (cb: () => void): (() => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

const current = (): RouteId => {
  const r = location.hash.slice(1);
  return ROUTES.some((x) => x.id === r) ? (r as RouteId) : DEFAULT_ROUTE;
};

export function useHashRoute(): RouteId {
  return useSyncExternalStore(subscribe, current);
}

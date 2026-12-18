// Hash router (#live, #status, #sessions, #settings): works on any static host.
// Only the first segment picks the view: #sessions/18 is still the Sessions
// view, which reads the rest itself (an open session).

import { splitHash, useHash } from '@/shared/hooks/use-hash';

import { DEFAULT_ROUTE, ROUTES, type RouteId } from '../routes';

export function routeOf(hash: string): RouteId {
  const { head } = splitHash(hash);
  return ROUTES.some((x) => x.id === head) ? (head as RouteId) : DEFAULT_ROUTE;
}

export function useHashRoute(): RouteId {
  return routeOf(useHash());
}

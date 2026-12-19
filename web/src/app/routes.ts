import type { ComponentType } from 'react';

import { LiveView } from '@/features/live';
import { SessionsView } from '@/features/sessions';
import { SettingsView } from '@/features/settings';
import { StatusView } from '@/features/status';

export type RouteId = 'live' | 'status' | 'sessions' | 'settings';

export interface RouteDef {
  id: RouteId;
  label: string;
  /** `active` is false while the view is kept mounted but hidden. */
  View: ComponentType<{ active: boolean }>;
}

export const ROUTES: RouteDef[] = [
  { id: 'live', label: 'Live', View: LiveView },
  { id: 'sessions', label: 'Sessions', View: SessionsView },
  { id: 'status', label: 'Status', View: StatusView },
  { id: 'settings', label: 'Settings', View: SettingsView },
];

export const DEFAULT_ROUTE: RouteId = 'live';

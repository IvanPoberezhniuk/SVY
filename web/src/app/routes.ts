import type { ComponentType } from 'react';

import { LiveView } from '@/features/live';
import { SessionsView } from '@/features/sessions';
import { SettingsView } from '@/features/settings';
import type { IconName } from '@/shared/ui';

export type RouteId = 'live' | 'sessions' | 'settings';

export interface RouteDef {
  id: RouteId;
  label: string;
  icon: IconName;
  /** `active` is false while the view is kept mounted but hidden. */
  View: ComponentType<{ active: boolean }>;
}

export const ROUTES: RouteDef[] = [
  { id: 'live', label: 'Live', icon: 'map', View: LiveView },
  { id: 'sessions', label: 'Sessions', icon: 'folder', View: SessionsView },
  { id: 'settings', label: 'Settings', icon: 'settings', View: SettingsView },
];

export const DEFAULT_ROUTE: RouteId = 'live';

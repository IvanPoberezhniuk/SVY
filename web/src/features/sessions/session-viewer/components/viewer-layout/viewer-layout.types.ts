import { type ReactNode } from 'react';

import { type MapData } from '@/features/map';
import { type MenuAction } from '@/shared/ui';

import { type TopProps } from '../top/top.types';

export interface LayoutProps extends Omit<TopProps, 'actions'> {
  data: MapData;
  /** Keep the map on `data.here` (playback). */
  follow?: boolean;
  /** Download menu. */
  downloads: MenuAction[];
  /** Under the map: the playback bar. */
  footer?: ReactNode;
}

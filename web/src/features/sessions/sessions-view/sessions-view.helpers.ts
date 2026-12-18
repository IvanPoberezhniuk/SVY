import { type MouseEvent } from 'react';

import { type SessionInfo } from '@/core/api';

export const stopClick = (e: MouseEvent): void => e.stopPropagation();

/** Local time, for the zip name: svy-sessions-20261218-1432.zip */
export function stamp(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export const idList = (xs: SessionInfo[]): string => xs.map((x) => `#${x.id}`).join(', ');

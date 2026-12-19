import { type MouseEvent } from 'react';

import { type SessionInfo } from '@/core/api';

export const stopClick = (e: MouseEvent): void => e.stopPropagation();

export const idList = (xs: SessionInfo[]): string => xs.map((x) => `#${x.id}`).join(', ');

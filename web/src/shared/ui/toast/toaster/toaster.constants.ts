import { theme } from '@/theme';

/** More toasts than this collapse into a pile. */
export const PILE_OVER = 3;

/** Toasts drawn in a collapsed pile: the newest and the edges behind it. */
export const PILE_SHOWN = 3;

/** Gap to the window edge, the bars and the FABs (space-5, as the FABs have). */
export const EDGE_GAP = parseInt(theme.space[5], 10);

/** From the window's right edge to clear the live view's FAB column. */
export const FAB_COLUMN = EDGE_GAP + parseInt(theme.size.fab, 10);

export const TOAST_WIDTH = parseInt(theme.size.toast, 10);

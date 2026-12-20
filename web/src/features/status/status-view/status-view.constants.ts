export const CARDS = ['conn', 'gps', 'sky', 'events', 'log'] as const;
export type CardId = (typeof CARDS)[number];

/** Open at first below md; the rest show only their summary line. */
export const PHONE_OPEN: readonly CardId[] = ['conn', 'gps'];

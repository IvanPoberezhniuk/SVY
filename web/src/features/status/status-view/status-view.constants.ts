export type CardId = 'conn' | 'gps' | 'sky' | 'events' | 'log';

export const CARDS: readonly CardId[] = ['conn', 'gps', 'sky', 'events', 'log'];

/** Open at first below md; the rest show only their summary line. */
export const PHONE_OPEN: readonly CardId[] = ['conn', 'gps'];

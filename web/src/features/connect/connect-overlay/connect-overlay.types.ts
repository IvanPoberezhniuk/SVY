export type LinkState = { busy: true } | { error: string } | null;
/** While a link connects: the picked card is centred, the other is gone
 *  (both faded while the dev mock connects). */
export type Focus = 'center' | 'gone' | 'faded' | null;

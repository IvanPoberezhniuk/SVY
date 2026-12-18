export type FabId = 'scan' | 'rec' | 'mark';
/** Result of a FAB press, shown as a label left of that button. `key`
 *  restarts the animation when the same button is pressed again. */
export interface Hint { fab: FabId; text: string; err: boolean; key: number }

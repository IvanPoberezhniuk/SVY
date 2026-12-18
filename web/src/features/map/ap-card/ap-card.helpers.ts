/** The card is over the map: a drag or wheel on it must not move the map. */
export const stop = (e: { stopPropagation(): void }): void => e.stopPropagation();

/** Keys go to whatever owns them: a field, a menu or dialog, the map (arrows pan it). */
export function ownedElsewhere(e: KeyboardEvent): boolean {
  const el = e.target instanceof Element ? e.target : null;
  return el?.closest('[role="menu"], [role="dialog"], dialog, .maplibregl-map') != null;
}

/** Space on a focused button presses that button, as on YouTube. */
export const onButton = (e: KeyboardEvent): boolean =>
  ownedElsewhere(e) || (e.target instanceof Element && e.target.closest('button, a, [role="button"], [role="menuitem"]') != null);

export const speedLabel = (v: number): string => `${v}×`;

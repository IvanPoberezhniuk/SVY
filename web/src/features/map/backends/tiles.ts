// The online map is used only if the OpenFreeMap style loads within 3 s: in
// the field the phone or laptop often has no internet, and then the canvas
// fallback is drawn.

import { STYLE_URL } from './style';

const PROBE_MS = 3000;

let tilesOk: Promise<boolean> | null = null;

export function probeTiles(): Promise<boolean> {
  tilesOk ??= (async () => {
    try {
      return (await fetch(STYLE_URL.dark, { signal: AbortSignal.timeout(PROBE_MS) })).ok;
    } catch {
      return false;
    }
  })();
  return tilesOk;
}

import { type MapPrefs } from '../map-prefs';

export interface Props {
  /** Class of the host's FAB, and the one it adds while the panel is open;
   *  default: the round island FAB of the Live view. */
  fabClass?: string;
  openClass?: string;
  className?: string;
}

export type ChoiceKey = 'view' | 'theme' | 'base' | 'streets';

export interface Choice<K extends ChoiceKey> {
  key: K;
  label: string;
  options: readonly { value: MapPrefs[K]; label: string }[];
}

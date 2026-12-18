// Outline icons drawn with currentColor (Tabler set, as connectionApp).

import { ICON_PATHS, type IconName } from './icon.constants';
import s from './icon.module.css';

export type { IconName };

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className ? `${s.icon} ${className}` : s.icon} aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

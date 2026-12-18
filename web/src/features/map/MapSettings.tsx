// Map settings: a FAB (its own look, or the host's) that opens a panel
// beside it with view (2D/3D), map style (dark/light), base (plain/satellite),
// street names (show/hide), label language and the app colour theme. Changes
// apply at once and are saved (mapPrefs, theme/current.ts).

import { useEffect, useId, useRef, useState } from 'react';

import { cx } from '@/shared/lib/cx';
import { AccentPicker, Icon, MenuItem, popClass, Select, ToggleButton, ToggleButtonGroup, usePresence } from '@/shared/ui';
import { theme } from '@/theme';

import { probeTiles } from './backends/tiles';
import { LANG_OPTIONS, setMapPrefs, useMapPrefs, type LangPref, type MapPrefs } from './mapPrefs';
import s from './MapSettings.module.css';

interface Props {
  /** Class of the host's FAB, and the one it adds while the panel is open;
   *  default: the round island FAB of the Live view. */
  fabClass?: string;
  openClass?: string;
  /** Where the panel opens: `left-up` (left of the FAB, bottom-aligned; FAB
   *  in a bottom corner) or `right-down` (right of it, top-aligned; FAB in
   *  the top-left corner). */
  placement?: 'left-up' | 'right-down';
  className?: string;
}

type ChoiceKey = 'view' | 'theme' | 'base' | 'streets';

interface Choice<K extends ChoiceKey> {
  key: K;
  label: string;
  options: readonly { value: MapPrefs[K]; label: string }[];
}

const VIEW: Choice<'view'> = { key: 'view', label: 'View', options: [{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }] };
const THEME: Choice<'theme'> = { key: 'theme', label: 'Theme', options: [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] };
const BASE: Choice<'base'> = { key: 'base', label: 'Map', options: [{ value: 'plain', label: 'Plain' }, { value: 'satellite', label: 'Satellite' }] };
const STREETS: Choice<'streets'> = { key: 'streets', label: 'Streets', options: [{ value: 'show', label: 'Show' }, { value: 'hide', label: 'Hide' }] };

export function MapSettings({ fabClass = s.fab, openClass = s.open, placement = 'left-up', className }: Props) {
  const prefs = useMapPrefs();
  const [open, setOpen] = useState(false);
  const { mounted, status } = usePresence(open, theme.motion.popOutMs);
  const [offline, setOffline] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const ids = useId();

  useEffect(() => {
    let alive = true;
    void probeTiles().then((ok) => alive && setOffline(!ok));
    return () => {
      alive = false;
    };
  }, []);

  // Close on Escape or a press anywhere outside the FAB and the panel.
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent): void => {
      // Escape in the open Labels list closes only the list.
      if (e.key === 'Escape' && !(e.target as Element | null)?.closest?.('[role=listbox]')) setOpen(false);
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const segmented = <K extends ChoiceKey>(c: Choice<K>) => (
    <div className={s.row}>
      <span className={s.label} id={`${ids}-${c.key}`}>{c.label}</span>
      <ToggleButtonGroup
        fullWidth
        aria-labelledby={`${ids}-${c.key}`}
        value={prefs[c.key]}
        onChange={(v) => setMapPrefs({ [c.key]: v } as Partial<MapPrefs>)}
      >
        {c.options.map((o) => <ToggleButton key={o.value} value={o.value}>{o.label}</ToggleButton>)}
      </ToggleButtonGroup>
    </div>
  );

  return (
    <div ref={root} className={cx(s.slot, className)}>
      {mounted && (
        <div className={cx(s.panel, popClass, placement === 'right-down' && s.rightDown)} data-status={status} role="dialog" aria-label="map settings">
          {segmented(VIEW)}
          {segmented(THEME)}
          {segmented(BASE)}
          {segmented(STREETS)}
          <div className={s.row}>
            <span className={s.label} aria-hidden="true">Labels</span>
            <Select<LangPref> fullWidth menuMaxHeight="none" aria-label="Labels" value={prefs.lang} onChange={(lang) => setMapPrefs({ lang })}>
              {LANG_OPTIONS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
            </Select>
          </div>
          <div className={s.row}>
            <span className={s.label} id={`${ids}-color`}>Color</span>
            <AccentPicker compact aria-labelledby={`${ids}-color`} />
          </div>
          {offline && <p className={s.note}>Offline map: applies when the online map loads.</p>}
        </div>
      )}
      <button
        type="button"
        className={cx(fabClass, open && openClass)}
        aria-label="map settings"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="settings" />
      </button>
    </div>
  );
}

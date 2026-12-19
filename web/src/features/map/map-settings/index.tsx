// Map settings: a FAB (its own look, or the host's) that opens a panel to
// its left with view (2D/3D), map style (dark/light), base (plain/satellite),
// street names (show/hide), label language and the app colour theme. Changes
// apply at once and are saved (mapPrefs, theme/current.ts).

import { useEffect, useId, useRef, useState } from 'react';

import { cx } from '@/shared/lib/cx';
import {
  AccentPicker, Icon, MenuItem, popClass, Select, ToggleButton, ToggleButtonGroup, usePresence,
} from '@/shared/ui';
import { theme } from '@/theme';

import { probeTiles } from '../backends/tiles';
import { LANG_OPTIONS, setMapPrefs, useMapPrefs, type LangPref, type MapPrefs } from '../map-prefs';
import s from './map-settings.module.css';

import { type Choice, type ChoiceKey, type Props } from './map-settings.types';
import { BASE, STREETS, THEME, VIEW } from './map-settings.constants';

export function MapSettings({ fabClass = s.fab, openClass = s.open, className }: Props) {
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
        <div className={cx(s.panel, popClass)} data-status={status} role="dialog" aria-label="map settings">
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
        title="Map settings"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="settings" className={cx(s.gear, open && s.gearOpen)} />
      </button>
    </div>
  );
}

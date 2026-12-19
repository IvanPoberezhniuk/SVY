// App shell: HUD on top, the routed views, and the nav: a bottom tab bar
// (text labels) at every size. The live map is always mounted and never
// hidden: the other views are pages over it, on a sheet (a centred column
// from md, so the map shows at its sides). Switching tabs never resizes or
// rebuilds the map. Those pages are mounted on first visit and then kept
// (hidden) so they keep their state. The HUD and tab bar are islands floating over the
// views, which then fill the whole window: --inset-top / --inset-bottom
// (app.module.css) tell a view how much of its top and bottom they cover,
// and ChromeContext where exactly they are (for panels at the sides).

import { useMemo, useRef, useState, type CSSProperties } from 'react';

import { ChromeContext, TabBarContext } from '@/shared/hooks/use-chrome';

import { ConnectOverlay } from '@/features/connect';
import { Hud } from '@/features/hud';
import { KeyGateHost } from '@/features/owner-key';
import { useMapPrefs } from '@/features/map';
import { cx } from '@/shared/lib/cx';
import { ModalHost, Toaster, ToggleButton, ToggleButtonGroup } from '@/shared/ui';

import { ROUTES, type RouteId } from '../routes';
import { useHashRoute } from '../hooks/use-hash-route';
import { useStatusToasts } from '../hooks/use-status-toasts';
import s from './app.module.css';

import { useIsland } from './hooks/use-island';

export function App() {
  const route = useHashRoute();
  useStatusToasts();
  const [visited, setVisited] = useState<ReadonlySet<RouteId>>(() => new Set(['live', route]));
  if (!visited.has(route)) setVisited(new Set([...visited, route]));
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const topIsland = useIsland(top);
  const bottomIsland = useIsland(bottom);
  const [tabBar, setTabBar] = useState<HTMLElement | null>(null);
  const chrome = useMemo(() => ({ top: topIsland, bottom: bottomIsland }), [topIsland, bottomIsland]);
  const insets = { '--inset-top': `${topIsland?.height ?? 0}px`, '--inset-bottom': `${bottomIsland?.height ?? 0}px` } as CSSProperties;
  // The islands float over the light live map: solid, borderless (global.css).
  const mapPrefs = useMapPrefs();
  const lightMap = route === 'live' && mapPrefs.theme === 'light' && mapPrefs.base === 'plain';

  return (
    <ChromeContext value={chrome}>
      <TabBarContext value={tabBar}>
      <div className={s.body} style={insets} data-map-light={lightMap || undefined}>
        <div ref={top} className={s.top}>
          <Hud />
        </div>
        <main className={s.main}>
          {/* Live first: the map under everything. Behind a page it is
              inert (the page owns the pointer and focus). */}
          {ROUTES.filter((r) => visited.has(r.id)).map(({ id, View }) => (id === 'live'
            ? (
              <div key={id} className={s.view} inert={route !== 'live'}>
                <View active={route === 'live'} />
              </div>
            )
            : (
              <div key={id} className={cx(s.view, s.page)} hidden={id !== route}>
                <View active={id === route} />
              </div>
            )))}
          <div className={s.sheet} hidden={route === 'live'} />
          <ConnectOverlay />
        </main>
        <div ref={bottom} className={s.bottom}>
          <nav ref={setTabBar} className={s.nav} aria-label="views">
            <ToggleButtonGroup bare size="large" value={route} className={s.tabs} style={{ '--tabs': ROUTES.length } as CSSProperties}>
              {ROUTES.map((r) => <ToggleButton key={r.id} value={r.id} href={`#${r.id}`}>{r.label}</ToggleButton>)}
            </ToggleButtonGroup>
          </nav>
        </div>
      </div>
      <Toaster besideFabs={route === 'live'} />
      <ModalHost />
      <KeyGateHost />
      </TabBarContext>
    </ChromeContext>
  );
}

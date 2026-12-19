---
name: svy-web-ui
description: TRIGGER when working on the SVY host link (svy_link USB frames, svy_api handlers), the hosted web app in web/ (Web Serial/Web Bluetooth connection, live map/table, sessions, in-browser decrypt, key setup, settings), OUI vendor lookup, map tiles/offline fallback, or the UI look and design tokens.
---

# SVY USB link, API and web app

The payload has no Wi-Fi access point (SoftAP removed 2026-12-17; see the
superseded register in `svy-project-plan`). Contracts:

- `docs/api.md`: routes and JSON shapes, transport-free. Firmware handlers in
  `svy_api` and `web/src/core/api.ts` change together.
- `docs/link-protocol.md`: USB framing (COBS + CRC-16, REQ/RESP/EVT frames).
  `svy_frame.c`, `tools/svy.py` and `web/src/core/link/frame.ts` must all pass its
  test vector.
- `docs/ble-gatt.md`: BLE status/control/AP feed (`web/src/core/link/ble-codec.ts`).

## Firmware side

- `svy_api_handle(req, len, out)` parses `"METHOD PATH\n"` + JSON body and
  writes through a sink (`head`, `data`, `end`). JSON is streamed in pieces of
  up to 3584 B; session downloads are BINARY with unknown length.
- `svy_link`: UART0 (GPIO43/44, CH343) at `CONFIG_SVY_LINK_BAUD` = 921600.
  The host counts as attached for 5 s after any frame; hosts ping `GET /ping`
  every 2 s. While attached: EVT_STATUS at 1 Hz and EVT_LOG lines (log hook on
  `esp_log_set_vprintf`, 4 KB ringbuffer, joined into whole lines).
- The console is on native USB-Serial-JTAG; UART0 carries no text after boot.

## Web app structure (`web/`, yarn + Vite + React 19 + TS strict)

Hosted as a static site (`base: './'`), not embedded in the firmware.
Web Serial and Web Bluetooth need a secure context (HTTPS or localhost) and
Chrome/Edge; there is no iPhone client. Imports use the `@/` alias (= `src/`).
Layers import only "downward": theme, core -> store -> shared -> features -> app
(ESLint `no-restricted-imports` guards core/ and shared/).

```
src/
  main.tsx             applyTheme() -> <App/> -> boot()
  app/                 shell: app/index.tsx (HUD, kept-alive views, tab bar, toaster),
                       routes.ts, hooks/use-hash-route.ts (#live/#status/#sessions/#settings), boot.ts (?mock, OUI)
  theme/
    breakpoints.ts     MUI breakpoints (xs/sm/md/lg/xl) + media.up/down
    theme.ts           design tokens: the ONLY place colours/sizes/z-index live (amber = default)
    accents.ts         colour themes (amber/blue/green/white/red/purple): tint overrides, themeFor()
    current.ts         theme in use (localStorage svy.accent): get/set/useAccent, currentTheme, rssiColor
    css-vars.ts        theme -> :root CSS variables (--color-text-dim, --space-4, --z-drawer…)
    global.css         element defaults only
  core/                FRAMEWORK-FREE, vitest-covered
    api.ts             typed calls over the active Device (call/raw/sessionBytes)
    format.ts, gnss.ts, keys.ts (unlocked owner key in memory),
    query.ts (TanStack Query client), status-events.ts (event timeline)
    link/              frame.ts, serial.ts (VID 0x1a86), ble.ts, ble-codec.ts, device.ts,
                       connection.ts, mock.ts (dev only, `?mock`)
    crypto/            session.ts (.svy parse+decrypt), record.ts, keyfile.ts (scrypt N=2^15), bytes.ts
    survey/            aggregate.ts, export.ts (CSV/GeoJSON/KML/WiGLE), oui.ts,
                       timeline.ts (playback), merge.ts (several sessions as one survey),
                       report.ts (printable HTML; escape every value, SSIDs are hostile input)
  store/               live-store.ts (connect/disconnect, status, aps Map, track, logs;
                       topic revisions) + hooks: useLive, useStatus, useLink,
                       useOnLinkSettled, useUnlockedKey
  shared/
    ui/                button/, card/ (Row/Col/Stack), form/*, key-value/, text/ (tone), icon/,
                       progress-ring/, toast/ (useToast() + toaster/), modal/, ...; index.ts barrel
    lib/, hooks/       cx, download, errMsg, zip (fflate), safe-storage (zustand persist), json (zod);
                       use-throttled-value, use-hash, use-chrome, use-media-query,
                       use-swipe-down, use-stick-to-bottom
  features/            one folder per screen/widget, public API via index.ts;
                       each component is <name>/index.tsx (layout: docs/code-style.md)
    hud/ connect/ live/ map/ (svy-map/, map-settings/, map-prefs.ts + backends/maplibre.ts, style.ts, canvas.ts) ap-table/
    status/ (connection, GPS + hint, satellites: sky plot + C/N0 table from /api/gps/sky,
             scanner/recording, event timeline, device log; each card folds via fold-card/); the HUD GPS cell links to #status
    sessions/ playback/ (session playback bar) settings/ (owner key, appearance, payload config) owner-key/
```

- Styling: CSS modules (`*.module.css`, camelCase class names) using only
  theme variables. Canvas and MapLibre code read `currentTheme()` / `rssiColor` from
  `@/theme` when they draw (never a module-level copy of `theme.colors`), so a colour
  theme change reaches them; SvyMap rebuilds the style on `useAccent()`.
- `yarn verify` = tsc (TS 7) + eslint (runs on the TS 6 API, aliased as
  `typescript`) + vitest. `yarn lint` alone for ESLint.
- `yarn dev` → `http://localhost:5173`; `?mock` connects the fake device
  (simulated flight, vector sessions #1/#2; import
  `Tests/vectors/v1_owner.svykey`, passphrase `svy-test-passphrase`).
- `yarn knip` lists unused files, exports and dependencies (not part of `verify`; what to keep:
  `docs/code-style.md`).
- `yarn build` → `web/dist`, to host over HTTPS. The mock is not in it.
- `/oui.json` (vendor map) is optional: `yarn build:oui oui.csv`
  writes `web/public/oui.json`. Without it the UI only marks
  locally-administered (random) MACs.
- Windows: run vitest from an upper-case drive path (`F:\...`). From a
  lower-case `f:\` cwd vitest loads twice and fails with
  "Cannot read properties of undefined (reading 'config')".

## Design tokens (mirror connectionApp `src/ui/Theme.h`)

Defined in `web/src/theme/theme.ts` (`theme.colors.bgWindow` -> `var(--color-bg-window)`).
Main values (short names here; in CSS the colours have the `--color-` prefix):

```css
--bg-window:#2d2d2d; --bg-base:#1e1e1e; --bg-alt:#353535; --bg-tooltip:#262626;
--border:#3a3a3a; --text:#ffbf4f; --text-dim:#bd8c28; --text-muted:#8c6928;
--accent:#ffb000; --ok:#3fd45a; --warn:#ffcc00; --caution:#ff8c00; --err:#ff4444;
--hud-strip:rgba(0,0,0,.51); --drawer:rgba(20,20,20,.84); --scrim:rgba(0,0,0,.37);
--font: ui-monospace, "Cascadia Mono", Consolas, monospace;
```

Colour themes (`web/src/theme/accents.ts`): Amber (the values above, default), Blue,
Green, White, Red, Purple. Each overrides only text/textDim/textMuted/accent, the glass
text, selection, strike, `map.ctrlIconFilter` and `map.compassIcon`. Status colours that
the tint would hide move: Green `ok` -> cyan #3fd4d4, Red `err` -> magenta #ff4fd8 and
its compass north -> white. Picked by `<AccentPicker>` in Settings > Appearance and the
map settings panel. `test/theme.test.ts` checks contrast (text/accent >= 4.5:1,
dim >= 3:1 on bg-base) for every theme: a new theme must pass it.

- HUD style: a translucent top strip over the map with GPS icon + fix/sats/accuracy, scan radar icon,
  AP count, REC ring with a clock, storage ring, and link icon. From md it is a floating island, like the
  tab bar. The radar icon pulses with
  `0.5 - 0.5*cos(2π·phase)` over 1.6 s (connectionApp `Theme::pulsePhase`).
- Stale GPS: grey out the marker and values (as the station does for `satellites = 0`).
- Status colors: fix/recording = ok, no_fix/no_time = warn, stale/no_key/full = caution,
  error/not_present = err.
- Icons: SVGs copied from `F:\ugv\connectionApp\resources\icons` (gps, plug-connected,
  plug-off, settings, trash, info-circle, x, square), recolored with `currentColor`.
- Touch-first: 44 px hit targets, bottom drawers, no hover-only actions.
- Icon buttons: always `<Button iconOnly>` (size.iconButton 36px square, iconSm icon,
  space-4 inside, invisible ring keeps the 44px hit target). Give the bar that holds
  one space-4 around it; don't pad icon buttons by hand.
- Hover/press feedback: transition `var(--motion-hover) var(--motion-ease)` (0.18s ease-in-out) on background/color; hover background `--color-bg-hover`, hover rules inside `@media (hover: hover)` plus `:active`/`:focus-visible`. `danger` buttons rest at `--color-icon-idle` (gray) and turn `--color-err` on hover.
- Active, selected, open and focused states of a bordered control: a 2px ring in the state's colour
  (`--size-border-strong`, or the 1px border + `box-shadow: inset 0 0 0 1px` so nothing shifts). `Button` does it
  itself for `aria-pressed`/`aria-expanded`. Field errors are 2px too. Not for: primary buttons and status chips (1px),
  the segmented control's pill, table rows and menu items (tint).
- Fading an item back (e.g. the other connect card while one connects): `fadeClass(out)`
  from `@/shared/ui` (tokens `motion.fade`, `opacity.faded`); don't hand-roll opacity transitions.
- Toasts: `const toast = useToast()` -> `toast.info/success/warn(text)`, `toast.error(textOrError, prefix?)` (outside
  components import `toast`). `<Toaster>` in App stacks them: under the HUD below md, bottom right from md (left of the
  FABs on Live); over 3 become a pile that opens on hover, focus or tap, which also holds the timers.
  `app/status-toasts.ts` picks the payload's own news worth one (recording stopped by itself, fix lost while recording,
  reboot, AP table full); routine changes stay in Status > Events. FAB results and field errors are shown in place.
- Form controls: the MUI-style components in `src/shared/ui/form/` (outlined `TextField`/`PasswordField`/`Select`
  with floating label, `Checkbox`, `Switch`, `FormControlLabel`, `FormGroup`, `ToggleButtonGroup`, `FileButton`).
  No raw `<input>`/`<select>` in features (ESLint). Select's list is a Floating UI popup (`zIndex.popover`),
  portalled into the nearest `dialog`/`[role=dialog]` so it is above modals and counts as "inside" panels.
- Layout by breakpoint (`theme/breakpoints.ts`, MUI scale):
  - All sizes: bottom tab bar, icon with the label to its right.
  - Below md: the AP table is a bottom sheet opened by a round button (swipe down closes it);
    HUD cells show icon + one value; only Connection and GPS start open on Status.
  - xs (<600): connect cards stacked.
  - sm (600+): connect cards side by side.
  - Live view, all sizes: map zoom top right, FABs bottom right (map settings last).
  - md (900+): Live AP table as a bottom-left panel
    (open by default only with a mouse, up to full height), session map and table side by side,
    Settings in two columns, Status in two columns (satellites, events and log span both),
    the session viewer is a modal card over the Sessions list.
  - lg (1200+): Sessions/Status/Settings content capped at `size.content` (1200 px), centred.

## Maps

In the field the phone or laptop may have no internet.
MapLibre GL + OpenFreeMap vector tiles (keyless) if the style loads within 3 s;
otherwise, or without WebGL, a canvas fallback (equirectangular projection,
track polyline, AP dots by RSSI, scale bar). maplibre-gl is bundled as a lazy
chunk (~310 KB gz), not fetched from a CDN; its worker URL is set explicitly
(`setWorkerUrl` + `?url` import), because Vite moves the file.

Map settings (Live: last FAB, panel opens to its left; saved in
`localStorage['svy.mapPrefs']`, both maps follow them; `features/map/map-prefs.ts`):
- View 2D/3D: 3D = pitch 60°, rotation, our `svy-buildings-3d` extrusion, terrain
  from AWS Terrain Tiles (Terrarium).
- Theme dark/light = OpenFreeMap `dark` / `liberty` style (map only, not the app UI).
- Map plain/satellite: Esri World Imagery under roads + labels (hybrid).
  **Unresolved**: Esri terms allow free non-commercial use with attribution only.
- Street names: show (default) or hide; place names and road numbers always show.
- Labels: browser language (default), local names, or a fixed language;
  `coalesce(name:<lang>, name:en, name:latin, name)`.
`backends/style.ts` builds the style (pure, vitest); the backend applies it with
`setStyle({diff: true})`, so markers survive a settings change.

## Merged survey and report

- Sessions: select two or more, "Open together" -> `openPart()` each, `buildSurvey()`, `SurveyViewer`.
  Wrong-key, unreadable and empty sessions are skipped and named; damaged ones keep their verified
  records. No playback (no common time axis), no URL. Routes go in `MapData.tracks`, never joined.
- Exports take `parts` for a merged survey: CSV gets a leading `session` column, GeoJSON/KML one
  track per session. Single-session exports still match `tools/svy.py`.
- Report (Download menu, one session or a survey): self-contained, no scripts, CSP `default-src 'none'`,
  colours from `theme.report`. A lost fix splits the route; distance counts only steps at >= 3.6 km/h.

## Decrypt in the browser

The key file is unlocked with the passphrase → the raw private key is held in memory only.
Download `/api/sessions/<id>` → `parseSession()` → records → map/table/export.
Report `open`/`truncated`/`auth_failed` like `tools/svy.py`.

// Design tokens: the ONLY place colours, sizes and timings are defined.
// Mirrors connectionApp src/ui/Theme.h (amber CRT/HUD look). `theme` is the
// default (amber) theme; accents.ts overrides its tint tokens for the other
// colour themes and current.ts holds the one in use.
//
// CSS reads them as custom properties (see css-vars.ts: theme.colors.textDim
// -> var(--color-text-dim)); canvas and MapLibre code read currentTheme()
// when they draw, so a theme change reaches them too.

export const theme = {
  colors: {
    bgWindow: '#2d2d2d',
    bgBase: '#1e1e1e',
    bgAlt: '#353535',
    bgTooltip: '#262626',
    /** Background of a clickable control under the pointer. */
    bgHover: '#444444',
    border: '#3a3a3a',
    text: '#ffbf4f',
    textDim: '#bd8c28',
    textMuted: '#8c6928',
    accent: '#ffb000',
    /** Softer than a pure terminal green, to sit with the tinted text. */
    ok: '#3fd45a',
    warn: '#ffcc00',
    caution: '#ff8c00',
    err: '#ff4444',
    /** Resting colour of a destructive icon (turns `err` on hover). */
    iconIdle: '#8a8a8a',
    /** Grey of what is off in the HUD, on the glass over a light map. */
    iconIdleGlass: '#c4c4c4',
    hudStrip: 'rgba(0, 0, 0, 0.51)',
    /** Floating controls over the map (HUD, tab bar, AP panel, FABs, zoom,
     *  map settings): the HUD's see-through black, blurred, 1px border.
     *  On a light map: a denser dark glass, more blur, no border (see --island-bg in global.css). */
    island: 'rgba(0, 0, 0, 0.51)',
    islandLight: 'rgba(20, 20, 20, 0.62)',
    /** Dim and muted text on that glass: the normal dim/muted ambers vanish
     *  on the grey the glass makes over a light map, so they go brighter. */
    textDimGlass: '#ffd98f',
    textMutedGlass: '#ffc560',
    drawer: 'rgba(20, 20, 20, 0.84)',
    scrim: 'rgba(0, 0, 0, 0.37)',
    selection: 'rgba(255, 176, 0, 0.15)',
    strike: 'rgba(140, 105, 40, 0.5)',
    /** Map marker outline / selection ring. */
    markerRing: '#ffffff',
    markerEdge: '#000000',
    /** "You are here" when GPS is not `fix`. */
    markerStale: '#777777',
  },
  font: {
    mono: 'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, "Roboto Mono", monospace',
  },
  fontSize: {
    xxs: '10px',
    xs: '11px',
    sm: '12px',
    md: '13px',
    base: '14px',
    lg: '16px',
  },
  space: {
    1: '2px',
    2: '4px',
    3: '6px',
    4: '8px',
    5: '10px',
    6: '12px',
    7: '16px',
    8: '24px',
  },
  /** Rounded design, to go with the pill-shaped HUD and tab bar islands. */
  radius: {
    /** Small marks: badges, key caps. */
    sm: '6px',
    /** Controls: buttons, inputs, channel chips, inset boxes. */
    md: '12px',
    /** Containers: panels, cards, dialogs, map frames. */
    lg: '20px',
    round: '50%',
    /** Fully rounded ends (pill / capsule). */
    pill: '999px',
  },
  size: {
    /** Minimum touch target. */
    hit: '44px',
    fab: '48px',
    /** Height of every floating bar from md (HUD, tab bar, closed AP panel),
     *  border included: the FAB height, so the islands and FABs line up. */
    island: '48px',
    /** Border of a pickable card (connect options). */
    borderStrong: '2px',
    bigButton: '56px',
    icon: '22px',
    /** Icon inside an icon-only button. */
    iconSm: '20px',
    /** Icon-only button: iconSm + 2 x space-4 inner padding. Its hit area is
     *  still `hit` (an invisible ring around it). */
    iconButton: '36px',
    /** HUD status icon: the height of its two text rows (fs-md + fs-xs lines). */
    iconHud: '32px',
    /** Live view AP table panel width (md and up). */
    sidePanel: '460px',
    /** Max width of page content (MUI Container lg). */
    content: '1200px',
    /** Max width of page content from xl (MUI Container xl). */
    contentWide: '1536px',
    /** Connect dialog max width. */
    dialog: '760px',
    /** Confirm/prompt modal max width (shared/ui/modal). */
    modal: '420px',
    /** Text field / select height (shared/ui/form): the touch target. */
    input: '44px',
    /** `size="small"` text field / select (dense panels, table filter). */
    inputSmall: '36px',
    /** Select popup list, before it scrolls (less when the screen is short). */
    menuMaxHeight: '320px',
    /** Checkbox square. */
    control: '20px',
    /** Switch track. */
    switchWidth: '40px',
    switchHeight: '24px',
    /** Toast max width, and its close badge. */
    toast: '360px',
    toastBadge: '22px',
  },
  zIndex: {
    map: 500,
    fab: 600,
    drawer: 700,
    viewer: 800,
    hud: 1000,
    /** HUD and tab bar wrappers: above the views, which run under them from
     *  md (the bars float over the map). */
    chrome: 1100,
    /** Connect screen: covers the whole app, bars included, until a link is up. */
    overlay: 1200,
    /** Select popup list (portalled to body): above the bars, under toasts. */
    popover: 1500,
    toast: 2000,
  },
  /** Printed survey report (core/survey/report.ts): always light, for paper.
   *  ap/alert pass the colour-blind check on white; alert also has its own shape. */
  report: {
    ink: '#191919',
    dim: '#666666',
    line: '#d9d9d9',
    surface: '#ffffff',
    ap: '#257de0',
    alert: '#f47230',
  },
  map: {
    /** 3D building extrusion colour on the dark / light vector style. */
    buildingDark: 'rgb(34,37,43)',
    buildingLight: '#ddd6ce',
    /**
     * Dark vector map: OpenFreeMap's stock roads sit a few grey levels above
     * black. Same lift as connectionApp MapRenderer::applyDarkContrast():
     * cool blue-grey roads, brighter towards motorways; blue water, green parks.
     */
    darkWater: 'rgb(18,27,40)',
    darkWaterway: 'rgb(30,44,62)',
    darkPark: 'rgb(20,28,22)',
    /** 2D footprints: the 3D extrusion's grey, edge below paths/minor roads. */
    darkBuilding: 'rgb(34,37,43)',
    darkBuildingEdge: 'rgb(52,55,62)',
    darkPath: 'rgb(58,60,66)',
    darkRoadMinor: 'rgb(78,80,88)',
    darkRoadMajorCasing: 'rgb(62,64,72)',
    darkRoadMajor: 'rgb(112,115,124)',
    darkRoadMajorSubtle: 'rgb(90,92,100)',
    darkMotorwayCasing: 'rgb(70,72,80)',
    darkMotorway: 'rgb(140,143,152)',
    darkMotorwaySubtle: 'rgb(100,102,110)',
    darkRail: 'rgb(64,64,68)',
    darkRailMinor: 'rgb(56,56,60)',
    /** Map label text and halo, per vector theme; satellite uses its own pair. */
    labelDarkText: '#f2f2f2',
    labelDarkHalo: '#000000',
    labelLightText: '#111111',
    labelLightHalo: '#ffffff',
    labelSatText: '#ffffff',
    labelSatHalo: '#000000',
    labelHaloWidth: 1.6,
    /** 3D view: camera tilt (degrees) and terrain height exaggeration. */
    pitch3d: 60,
    terrainExaggeration: 1.2,
    /** Turns MapLibre's dark control icons (zoom, compass) the colour of `text`. */
    ctrlIconFilter: 'invert(1) sepia(1) saturate(3) hue-rotate(-12deg)',
    /** Compass needle (3D): MapLibre's stock needle, recoloured instead of
     *  tinted. Bright north half a strong red; dim south half the dark brown
     *  the amber tint gave it. */
    compassIcon:
      `url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='29' height='29' viewBox='0 0 29 29'%3E` +
      `%3Cpath fill='%23ff2a2a' d='m10.5 14 4-8 4 8z'/%3E%3Cpath fill='%234d3a1f' d='m10.5 16 4 8 4-8z'/%3E%3C/svg%3E")`,
    /** Width of the map settings panel left of the FABs. */
    settingsPanel: '260px',
  },
  motion: {
    /** Live dot: 0.5 - 0.5*cos(2π·phase) over 1.6 s (Theme::pulsePhase). */
    pulse: '1.6s',
    fast: '0.2s',
    /** Fade in/out (shared/ui/fade). */
    fade: '0.25s',
    /** Connect overlay: the picked card slides to the centre while the other shrinks away. */
    move: '0.4s',
    /** A live reading gliding to its new value (satellites); under their 1 s poll. */
    data: '0.6s',
    dataMs: 600,
    /** Hover/press feedback on anything clickable. */
    hover: '0.18s',
    /** Easing for hover/press feedback. */
    ease: 'ease-in-out',
    /** Lifetime of a FAB's result label (live view): in, hold, fade out. */
    hint: '2.4s',
    /** Scan FAB: half a glow pulse (swell or fade) while a scan on/off command runs... */
    blink: '0.5s',
    /** ...for at least this long (ms), whatever the answer. */
    blinkMinMs: 3000,
    /** Popup (menu, list, settings panel) springing out of its button (shared/ui/pop)... */
    pop: '0.24s',
    popMs: 240,
    /** ...and shrinking back into it, quicker. */
    popOut: '0.14s',
    popOutMs: 140,
    /** Delay between a popup's rows cascading in. */
    stagger: '30ms',
    /** Easing with a slight overshoot for the popup grow. */
    spring: 'cubic-bezier(.34, 1.56, .64, 1)',
    /** Press feedback on a button's icon (shared/ui/icon-motion): pop, wave, nudge, shake. */
    press: '0.45s',
    /** One turn of a refresh/retry icon; it spins while the work runs and stops on a full turn. */
    spin: '0.7s',
    spinMs: 700,
    /** How long Copy/Save show a check mark after they worked. */
    doneMs: 1200,
    /** Time on screen of an info/success toast, and of a warning/error one. */
    toastMs: 4000,
    toastLongMs: 8000,
  },
  opacity: {
    /** An item pushed back while another is picked (shared/ui/fade). */
    faded: 0.35,
    /** A disabled control (buttons, fields, checkboxes). */
    disabled: 0.35,
  },
} as const;

/** Literal token types widened to string/number, so other colour themes
 *  (accents.ts) fit the same shape. */
type Widen<T> = { readonly [G in keyof T]: { readonly [K in keyof T[G]]: T[G][K] extends string ? string : T[G][K] extends number ? number : T[G][K] } };

export type Theme = Widen<typeof theme>;

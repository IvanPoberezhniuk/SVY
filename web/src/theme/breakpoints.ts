// Layout breakpoints: the Material UI defaults (xs 0, sm 600, md 900,
// lg 1200, xl 1536) and its helpers, mobile first.
//
//   all bottom tab bar (icon + label side by side)
//   xs  phone portrait        AP drawer at the bottom, stacked
//   sm  phone landscape,      connect options side by side
//       small tablet
//   md  tablet, laptop        AP table as a bottom-left panel,
//                             session map and table side by side, 2-col cards
//   lg  desktop               content capped at size.content, centred
//   xl  large desktop         (no extra changes)
//
// CSS cannot read custom properties inside @media, so CSS modules write the
// numbers literally: `@media (min-width: 900px)` for up('md') and
// `@media (max-width: 599.95px)` for down('sm'). test/breakpoints.test.ts
// fails on any other width.

export const breakpoints = { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 } as const;

export type Breakpoint = keyof typeof breakpoints;

/** MUI subtracts step/100 = 0.05 px so up(k) and down(k) never both match. */
const DOWN_STEP = 0.05;

export const media = {
  /** Width >= the breakpoint. */
  up: (k: Breakpoint): string => `(min-width: ${breakpoints[k]}px)`,
  /** Width < the breakpoint. */
  down: (k: Breakpoint): string => `(max-width: ${breakpoints[k] - DOWN_STEP}px)`,
  /** a <= width < b. */
  between: (a: Breakpoint, b: Breakpoint): string => `${media.up(a)} and ${media.down(b)}`,
};

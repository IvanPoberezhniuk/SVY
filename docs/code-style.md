# Code style (C firmware, host tools, web)

This adapts `F:\ugv\embedded_cpp_code_style_for_agent.md` to this project. The firmware is C11 on ESP-IDF, as the UGV ESP32 node is.

## Firmware (C)

- Names: `svy_<module>_<verb>()` for functions, `svy_<module>_t` for types,
  `SVY_<MODULE>_<NAME>` for macros/constants, `s_` prefix for file-static
  state, snake_case everywhere.
- Fixed-width integers (`uint32_t`, `int32_t`, ...) for state, protocol and
  storage fields. Never use a plain `int` in a serialized structure.
- Enums are typedef'd with explicit values when they are stored or sent.
- **Explicit serialization.** Never `memcpy`/`fwrite` a struct. Use the
  `svy_le_put_u32()` / `svy_le_get_u32()` helpers and offsets from
  `docs/session-format.md`. `_Static_assert` sizes and offsets.
- **Memory.** No heap after init in the scan/record path. Large tables
  (survey, track ring) are allocated once in PSRAM at startup. Small fixed
  buffers live in the module's static storage. `cJSON` (heap) is allowed only
  in the `svy_api` request handlers.
- **Timing.** Wrap-safe: `(uint32_t)(now_ms - last_ms) >= PERIOD_MS`.
- **ISRs/callbacks.** Event handlers only set bits or post to queues. No
  logging, no file I/O, no locking in the Wi-Fi event handler path.
- **Pure vs platform.** A module that can avoid ESP-IDF headers must avoid
  them and get a host test in `Tests/esp32/`. Platform glue lives in
  separate `*_esp.c` / task files.
- **Secrets.** Zero keys with `svy_secure_zero()` (volatile loop or
  `mbedtls_platform_zeroize`). Never log keys, passwords or passkeys.
- **Comments** explain why: timing assumptions, hardware behavior, protocol
  edge cases, lifetime. They don't narrate the code.
- **Failure behavior** is documented in the module header.
- Warnings: `-Wall -Wextra -Werror` on host tests. Component code builds
  warning-free.

## Python (`tools/`)

- Python 3.11, standard library plus `cryptography`. A single file is fine.
- Byte layouts come from the same tables as the C code. Use `struct` with `<`.

## Web (`web/`)

- yarn (classic, `packageManager` pinned), Vite, React 19, TypeScript strict, ES modules.
- Import through the `@/` alias (`@/core/...`, `@/shared/ui`), not long `../../` paths.
- Layers, each may import only from the ones before it (ESLint enforces core/ and shared/):
  `theme/`, `core/` → `store/` → `shared/` → `features/` → `app/`.
  One exception: `theme/current.ts` uses `shared/lib/safe-storage.ts`.
  - `src/core/` is framework-free (no React, no DOM UI): API, link, crypto, survey,
    format. Crypto and codec code is covered by vitest against `Tests/vectors/`.
  - `src/features/<name>/` owns one screen or widget: components, its hooks, its
    `*.module.css`, and an `index.ts` that is its only public entry.
- File layout: kebab-case file and folder names everywhere (`test/layout.test.ts`
  enforces it). Each component is a folder whose `index.tsx` holds only the component;
  what it needs sits beside it, a file only when there is something to put in it:

  ```text
  sessions-view/
    index.tsx                     SessionsView
    sessions-view.constants.ts    module-level constants
    sessions-view.helpers.ts      pure functions (no React; testable from test/)
    sessions-view.types.ts        types and props interfaces
    sessions-view.module.css
    hooks/use-x.ts                hooks only this component uses
    components/session-row/       private sub-components, same layout
  ```

  `.tsx` is only for `index.tsx` (and `src/main.tsx`). A feature keeps hooks in
  `hooks/use-*.ts`, feature-wide models (`session-model.ts`, `hud-model.ts`) at its root,
  and a CSS module several of its components share as `<feature>.module.css`. Import
  across component folders through `@/`; relative paths stay inside one component.
- Breakpoints: the Material UI scale in `src/theme/breakpoints.ts` (xs 0,
  sm 600, md 900, lg 1200, xl 1536), mobile first. CSS writes them literally:
  `@media (min-width: 900px)` = `up('md')`, `@media (max-width: 599.95px)` =
  `down('sm')`; JS uses `media.up('md')`. `test/breakpoints.test.ts` rejects
  any other width.
- Design tokens live only in `src/theme/theme.ts` (they mirror connectionApp `Theme.h`).
  CSS reads them as `var(--color-…)`, `var(--space-…)` etc.; canvas/MapLibre code
  imports `theme`. No literal colours in components or CSS modules.
- Styles: one CSS module per component; `src/theme/global.css` only for element defaults.
- Form controls come from `@/shared/ui` (`TextField`, `PasswordField`, `Select` + `MenuItem`,
  `Checkbox`, `Switch`, `FormControlLabel`, `FormGroup`, `ToggleButtonGroup`, `FileButton`), with
  Material UI prop names. ESLint rejects raw `<input>`/`<select>`/`<textarea>` in `features/` and `app/`.
- State and data: shared state in zustand stores; saved state goes through `safeStorage`
  (`shared/lib/safe-storage.ts`, never throws) and is checked with zod (`shared/lib/json.ts`).
  Device API reads in views use TanStack Query (`core/query.ts`).
- `yarn knip` lists unused files, exports and dependencies. It is not part of `verify`:
  a few exports are kept on purpose (format constants, UI kit parts), so it exits non-zero.
- `yarn verify` (tsc + eslint + vitest) must pass before a change is done.

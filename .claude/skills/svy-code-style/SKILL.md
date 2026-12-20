---
name: svy-code-style
description: TRIGGER when writing, changing, reviewing or auditing SVY firmware C code (firmware/main, firmware/components/svy_*, Tests/esp32) — memory and heap rules, task stacks, shared state and locks, error handling, serialization, timing, static asserts, or when asked to check the firmware against the code style.
---

# SVY firmware code style

The rules are in `docs/code-style.md`, section "Firmware (C)". Read it first;
it is the only copy. This skill says how to apply and check them.

## Writing code

1. Read the module header: it states failure behavior, the owning task and locks.
2. Decide whether the logic can be pure C. If so, it goes in a file without
   ESP-IDF headers and gets a test in `Tests/esp32/`, added to `tools/test-host.ps1`.
3. Before finishing, go through the manual checks below for the lines you changed.

## Audit

Scope: `firmware/main`, `firmware/components/svy_*`. Not `minmea` (vendored,
unmodified), `managed_components`, `build*`.

### 1. Searches

A hit is a question, not a finding: read the code around it.

| Search (regex) | Expected |
|---|---|
| `\b(malloc\|calloc\|realloc\|strdup\|heap_caps_\w*alloc)\(` | init functions only |
| `cJSON_` | `svy_api.c` only, every path reaches `cJSON_Delete` |
| `\b(strcpy\|strcat\|sprintf\|strtok\|gets\|alloca\|atoi\|atof)\(` | none |
| `ESP_ERROR_CHECK` | boot and task start only |
| `volatile` | single flags or counters, not a group of related values |
| `portMAX_DELAY` | mutexes held briefly; never in an event handler |
| `fread\|fwrite\|readdir` | errors are told apart from end of data |
| `nvs_get_` | only `NOT_FOUND` selects a default where a wrong default does harm |
| `> *\w+ *\+ *\w*_MS` | none (not wrap-safe) |

### 2. Manual checks

- **Shared state:** for each file-static, which tasks read and write it, and
  which lock covers both sides? Priorities: gps 6, scanner 5, link 4, writer 3,
  main 1; NimBLE host and Wi-Fi are higher. A higher-priority task can run
  between any two statements of a lower one.
- **Caches:** can an invalidation arrive while the value is being recomputed?
- **Failure paths:** every error is visible in the status, an API error or a log,
  and never looks like success. Keys and plaintext are zeroed on each path.
- **Stacks:** add up the large locals along the deepest call path of a task.
- **Formats:** offsets are named and asserted; the docs and the Python and web
  readers still match.
- **Comments:** header claims still match the code.

### 3. Tools

Run the read-only ones together; the build goes last, after the final edit.

```powershell
.\tools\test-host.ps1              # -Wall -Wextra -Werror -Wshadow -Wconversion
. C:\esp\v6.0.2\esp-idf\export.ps1
idf.py -C firmware build           # no warnings from svy_* files
```

For the ESP-IDF glue files, recompile each `svy_*` entry of
`firmware/build/compile_commands.json` with `-fsyntax-only -Wshadow -Wconversion
-Wno-sign-conversion -Wdouble-promotion -Wvla -Wformat=2 -Wno-error`, and keep only
warnings located in `svy_*` or `main`. IDF headers are noisy under these flags,
so they are not part of the normal build.

### 4. Report

One row per confirmed finding, most severe first: severity, `file:line`, rule,
what goes wrong and when, fix. List separately what needs the board (stack
high-water marks, timing, radio behavior). Don't report style preferences that
`docs/code-style.md` does not state.

Never flash, burn eFuses or change `sdkconfig*` as part of an audit.

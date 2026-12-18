#ifndef SVY_CRASH_H
#define SVY_CRASH_H

/* Last crash from the core dump partition ("coredump", 64 KB, ELF, task
 * stacks only: CONFIG_ESP_COREDUMP_CAPTURE_DRAM stays off so the recorder's
 * plaintext chunk buffer and the survey table are never dumped).
 *
 * The panic handler writes the dump; at boot svy_crash_init() reads its
 * summary for the log and /api/status. The full dump is read with
 * `idf.py -p COMx coredump-info` (UART0/CH343, the flashing port) and
 * erased with DELETE /api/coredump. A new crash overwrites the old dump.
 *
 * SECURITY: the dump holds task stacks, which can contain records of the
 * last seconds (SSID, BSSID, position) in plaintext. The partition is not
 * encrypted until phase 6 (flash encryption). Decided 2026-12-18 (user).
 *
 * Failure behaviour: no partition, an empty one or a corrupt dump -> no
 * crash info (present = false); nothing else depends on it. */

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_CRASH_BT_MAX 16u

typedef struct {
    bool present;              /* a valid dump is stored */
    bool this_boot;            /* this boot followed a panic / watchdog reset */
    char task[16];
    uint32_t pc;
    uint32_t exc_cause;        /* Xtensa EXCCAUSE */
    uint32_t exc_vaddr;
    uint8_t bt_depth;
    bool bt_corrupted;
    uint32_t bt[SVY_CRASH_BT_MAX];
} svy_crash_info_t;

/* Reads the stored dump's summary and logs it. Call once at boot. */
void svy_crash_init(void);
void svy_crash_get(svy_crash_info_t *out);
/* Erases the stored dump (after it has been read). */
esp_err_t svy_crash_erase(void);

#endif /* SVY_CRASH_H */

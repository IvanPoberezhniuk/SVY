#ifndef SVY_STORE_H
#define SVY_STORE_H

/* Sealed session files on LittleFS (partition "storage", mounted at /svy),
 * named /svy/NNNNNN.svy. Files only ever receive ciphertext from svy_seal.
 *
 * Failure behaviour: if mounting fails and either superblock still carries
 * the LittleFS magic, the partition is NOT formatted (it may hold sessions);
 * it is formatted only when it holds no LittleFS at all (erased flash or
 * foreign data). Callers see svy_store_mounted() == false and the recorder
 * reports `error`. */

#include "esp_err.h"
#include "svy_seal_format.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#define SVY_STORE_BASE "/svy"
#define SVY_STORE_MAX_LIST 64u

typedef struct {
    uint32_t id;
    uint32_t bytes;
    /* From the plaintext header. header_ok is false when the file is shorter
     * than the header or the header does not decode (created_unix and kid
     * are then zero). created_unix is 0 when the session began before GPS time. */
    bool header_ok;
    uint32_t created_unix;
    uint8_t kid[SVY_SEAL_KID_LEN];
} svy_store_entry_t;

esp_err_t svy_store_mount(void);
bool svy_store_mounted(void);
/* Cached: a full LittleFS walk runs only after mount/close/delete or a write
 * error; appended bytes are added in between. Any task may call it. */
void svy_store_usage(size_t *total, size_t *used);
uint8_t svy_store_used_pct(void);

void svy_store_path(uint32_t id, char *buf, size_t size);
/* Creates a new file; fails if it exists. */
esp_err_t svy_store_create(uint32_t id, FILE **out);
/* Writes all bytes, then fflush + fsync so the data survives a power cut. */
esp_err_t svy_store_append(FILE *f, const uint8_t *data, size_t len);
void svy_store_close(FILE *f);

/* Lists up to `max` sessions, newest id first, with each file's header
 * fields (one 112-byte read per file). Returns the count. */
uint32_t svy_store_list(svy_store_entry_t *out, uint32_t max);
esp_err_t svy_store_delete(uint32_t id);
/* Highest session id on the partition, 0 if none (or not mounted). */
uint32_t svy_store_max_id(void);

#endif /* SVY_STORE_H */

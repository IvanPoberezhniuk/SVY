#include "svy_store.h"

#include "svy_store_probe.h"

#include "esp_littlefs.h"
#include "esp_log.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static const char *TAG = "store";
static const char *PARTITION = "storage";

static bool s_mounted;
/* Guards everything below: the main, link and writer tasks all use it. */
static portMUX_TYPE s_usage_lock = portMUX_INITIALIZER_UNLOCKED;
static size_t s_total;
static size_t s_used;
static size_t s_added;          /* bytes appended since the newest walk started */
static uint32_t s_walk;         /* number of the newest walk */
static bool s_usage_dirty = true;

static void usage_mark_dirty(void)
{
    taskENTER_CRITICAL(&s_usage_lock);
    s_usage_dirty = true;
    taskEXIT_CRITICAL(&s_usage_lock);
}

/* True when the partition holds a LittleFS superblock (possibly damaged).
 * A read error counts as "has data": never format what we could not read. */
static bool partition_has_lfs(void)
{
    const esp_partition_t *part =
        esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_ANY, PARTITION);
    if (part == NULL) {
        return true;
    }
    uint8_t b0[SVY_LFS_PROBE_LEN];
    uint8_t b1[SVY_LFS_PROBE_LEN];
    if (esp_partition_read(part, 0u, b0, sizeof(b0)) != ESP_OK ||
        esp_partition_read(part, part->erase_size, b1, sizeof(b1)) != ESP_OK) {
        return true;
    }
    return svy_store_has_lfs_magic(b0, b1);
}

esp_err_t svy_store_mount(void)
{
    const esp_vfs_littlefs_conf_t conf = {
        .base_path = SVY_STORE_BASE,
        .partition_label = PARTITION,
        .format_if_mount_failed = false,
        .dont_mount = false,
    };
    esp_err_t err = esp_vfs_littlefs_register(&conf);
    if (err == ESP_FAIL) {
        /* Only a partition without a LittleFS superblock (erased flash or
         * foreign data) is formatted. A damaged LittleFS may still hold
         * sessions: it is reported, not wiped. */
        if (partition_has_lfs()) {
            ESP_LOGE(TAG, "mount failed on an existing LittleFS; NOT formatting (sessions kept)");
        } else {
            ESP_LOGW(TAG, "no LittleFS on '%s'; formatting", PARTITION);
            err = esp_littlefs_format(PARTITION);
            if (err == ESP_OK) {
                err = esp_vfs_littlefs_register(&conf);
            }
        }
    }
    s_mounted = err == ESP_OK;
    if (!s_mounted) {
        ESP_LOGE(TAG, "storage unavailable: %s", esp_err_to_name(err));
        return err;
    }
    usage_mark_dirty();
    size_t total = 0u, used = 0u;
    svy_store_usage(&total, &used);
    ESP_LOGI(TAG, "mounted %s: %u / %u KB used", SVY_STORE_BASE, (unsigned)(used / 1024u),
             (unsigned)(total / 1024u));
    return ESP_OK;
}

bool svy_store_mounted(void)
{
    return s_mounted;
}

/* lfs_fs_size() walks every block of the file system (47-226 ms measured on
 * the bench), and every flash read turns the cache off: all tasks not in IRAM
 * stop for that long. So the result is cached and recomputed only after
 * mount/close/delete or a write error, never on a timer while recording;
 * appended bytes are added in between. Between walks `used` can be low by
 * about one block per open file plus metadata (a few KB), far below the 2 %
 * full margin.
 *
 * The dirty flag is cleared before the walk, so a delete or close during it
 * triggers another one; bytes appended meanwhile are added to the result
 * (possibly twice, at most a chunk: an overestimate is the safe side). Other
 * callers get the previous value while a walk runs. */
static void usage_add(size_t bytes)
{
    taskENTER_CRITICAL(&s_usage_lock);
    s_added += bytes;
    s_used += bytes;
    if (s_used > s_total) {
        s_used = s_total;
    }
    taskEXIT_CRITICAL(&s_usage_lock);
}

void svy_store_usage(size_t *total, size_t *used)
{
    *total = 0u;
    *used = 0u;
    if (!s_mounted) {
        return;
    }
    const int64_t now_us = esp_timer_get_time();
    taskENTER_CRITICAL(&s_usage_lock);
    const bool resync = s_usage_dirty;
    uint32_t walk = 0u;
    if (resync) {
        s_usage_dirty = false;
        s_added = 0u;
        walk = ++s_walk;
    }
    taskEXIT_CRITICAL(&s_usage_lock);
    if (resync) {
        size_t t = 0u, u = 0u;
        if (esp_littlefs_info(PARTITION, &t, &u) == ESP_OK) {
            const int64_t took_us = esp_timer_get_time() - now_us;
            if (took_us > 20000) {
                ESP_LOGI(TAG, "usage scan took %lu ms", (unsigned long)(took_us / 1000));
            }
            taskENTER_CRITICAL(&s_usage_lock);
            if (walk == s_walk) {           /* else a newer walk has the better result */
                s_total = t;
                s_used = s_added < t - u ? u + s_added : t;
            }
            taskEXIT_CRITICAL(&s_usage_lock);
        } else {
            usage_mark_dirty();             /* retry on the next call */
        }
    }
    taskENTER_CRITICAL(&s_usage_lock);
    *total = s_total;
    *used = s_used;
    taskEXIT_CRITICAL(&s_usage_lock);
}

uint8_t svy_store_used_pct(void)
{
    size_t total, used;
    svy_store_usage(&total, &used);
    return total == 0u ? 100u : (uint8_t)((used * 100u) / total);
}

void svy_store_path(uint32_t id, char *buf, size_t size)
{
    snprintf(buf, size, SVY_STORE_BASE "/%06lu.svy", (unsigned long)id);
}

esp_err_t svy_store_create(uint32_t id, FILE **out)
{
    if (!s_mounted) {
        return ESP_ERR_INVALID_STATE;
    }
    char path[32];
    svy_store_path(id, path, sizeof(path));
    /* "x": never overwrite an existing session. */
    FILE *f = fopen(path, "wbx");
    if (f == NULL) {
        ESP_LOGE(TAG, "create %s: errno %d", path, errno);
        return ESP_FAIL;
    }
    *out = f;
    return ESP_OK;
}

esp_err_t svy_store_append(FILE *f, const uint8_t *data, size_t len)
{
    if (fwrite(data, 1, len, f) != len || fflush(f) != 0 || fsync(fileno(f)) != 0) {
        ESP_LOGE(TAG, "write failed: errno %d", errno);
        usage_mark_dirty();
        return ESP_FAIL;
    }
    usage_add(len);
    return ESP_OK;
}

void svy_store_close(FILE *f)
{
    if (f != NULL) {
        fclose(f);
        usage_mark_dirty();
    }
}

/* Header fields for the list. A short or bad header (a file created a moment
 * ago, or damaged) leaves header_ok false; the file is still listed. */
static void read_header(const char *path, svy_store_entry_t *e)
{
    FILE *f = fopen(path, "rb");
    if (f == NULL) {
        return;
    }
    uint8_t buf[SVY_SEAL_HEADER_LEN];
    const size_t got = fread(buf, 1, sizeof(buf), f);
    fclose(f);
    svy_seal_header_t h;
    if (got == sizeof(buf) && svy_seal_header_decode(buf, &h)) {
        e->header_ok = true;
        e->created_unix = h.created_unix;
        memcpy(e->kid, h.key_id, sizeof(e->kid));
    }
}

uint32_t svy_store_list(svy_store_entry_t *out, uint32_t max)
{
    if (!s_mounted) {
        return 0u;
    }
    DIR *dir = opendir(SVY_STORE_BASE);
    if (dir == NULL) {
        return 0u;
    }
    /* Pass 1: scan the whole directory and keep the `max` highest ids, sorted
     * newest first (insertion into out[]). readdir order is not id order, so
     * stopping at `max` entries would drop the newest sessions. */
    uint32_t n = 0u;
    struct dirent *e;
    while ((e = readdir(dir)) != NULL) {
        uint32_t id = 0u;
        if (max == 0u || !svy_store_parse_name(e->d_name, &id)) {
            continue;
        }
        uint32_t i;
        if (n < max) {
            i = n++;
        } else if (id > out[max - 1u].id) {
            i = max - 1u;                         /* evict the oldest kept id */
        } else {
            continue;
        }
        while (i > 0u && out[i - 1u].id < id) {
            out[i] = out[i - 1u];
            --i;
        }
        memset(&out[i], 0, sizeof(out[i]));
        out[i].id = id;
    }
    closedir(dir);

    /* Pass 2: size and header only for the kept files. */
    for (uint32_t i = 0u; i < n; ++i) {
        char path[32];
        svy_store_path(out[i].id, path, sizeof(path));
        struct stat st;
        out[i].bytes = stat(path, &st) == 0 ? (uint32_t)st.st_size : 0u;
        read_header(path, &out[i]);
    }
    return n;
}

esp_err_t svy_store_delete(uint32_t id)
{
    char path[32];
    svy_store_path(id, path, sizeof(path));
    if (unlink(path) != 0) {
        return ESP_ERR_NOT_FOUND;
    }
    usage_mark_dirty();
    return ESP_OK;
}

uint32_t svy_store_max_id(void)
{
    if (!s_mounted) {
        return 0u;
    }
    DIR *dir = opendir(SVY_STORE_BASE);
    if (dir == NULL) {
        return 0u;
    }
    uint32_t max = 0u;
    struct dirent *e;
    while ((e = readdir(dir)) != NULL) {
        uint32_t id = 0u;
        if (svy_store_parse_name(e->d_name, &id) && id > max) {
            max = id;
        }
    }
    closedir(dir);
    return max;
}

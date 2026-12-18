#include "svy_store.h"

#include "esp_littlefs.h"
#include "esp_log.h"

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

esp_err_t svy_store_mount(void)
{
    const esp_vfs_littlefs_conf_t conf = {
        .base_path = SVY_STORE_BASE,
        .partition_label = PARTITION,
        /* Only a never-formatted partition gets formatted; a mount error on
         * existing data is reported, not wiped. */
        .format_if_mount_failed = false,
        .dont_mount = false,
    };
    esp_err_t err = esp_vfs_littlefs_register(&conf);
    if (err == ESP_FAIL) {
        ESP_LOGW(TAG, "mount failed; formatting a fresh '%s' partition", PARTITION);
        err = esp_littlefs_format(PARTITION);
        if (err == ESP_OK) {
            err = esp_vfs_littlefs_register(&conf);
        }
    }
    s_mounted = err == ESP_OK;
    if (!s_mounted) {
        ESP_LOGE(TAG, "storage unavailable: %s", esp_err_to_name(err));
        return err;
    }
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

void svy_store_usage(size_t *total, size_t *used)
{
    *total = 0u;
    *used = 0u;
    if (s_mounted) {
        (void)esp_littlefs_info(PARTITION, total, used);
    }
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
        return ESP_FAIL;
    }
    return ESP_OK;
}

void svy_store_close(FILE *f)
{
    if (f != NULL) {
        fclose(f);
    }
}

static int compare_desc(const void *a, const void *b)
{
    const uint32_t ia = ((const svy_store_entry_t *)a)->id;
    const uint32_t ib = ((const svy_store_entry_t *)b)->id;
    return ia < ib ? 1 : ia > ib ? -1 : 0;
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
    uint32_t n = 0u;
    struct dirent *e;
    while ((e = readdir(dir)) != NULL && n < max) {
        char *end = NULL;
        const unsigned long id = strtoul(e->d_name, &end, 10);
        if (end == NULL || strcmp(end, ".svy") != 0) {
            continue;
        }
        char path[32];
        svy_store_path((uint32_t)id, path, sizeof(path));
        struct stat st;
        memset(&out[n], 0, sizeof(out[n]));
        out[n].id = (uint32_t)id;
        out[n].bytes = stat(path, &st) == 0 ? (uint32_t)st.st_size : 0u;
        read_header(path, &out[n]);
        n++;
    }
    closedir(dir);
    qsort(out, n, sizeof(out[0]), compare_desc);
    return n;
}

esp_err_t svy_store_delete(uint32_t id)
{
    char path[32];
    svy_store_path(id, path, sizeof(path));
    return unlink(path) == 0 ? ESP_OK : ESP_ERR_NOT_FOUND;
}

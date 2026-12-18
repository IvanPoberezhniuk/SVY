#include "svy_crash.h"

#include "esp_core_dump.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"

#include <string.h>

static const char *TAG = "crash";

static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static svy_crash_info_t s_info;

static bool reset_was_crash(esp_reset_reason_t r)
{
    return r == ESP_RST_PANIC || r == ESP_RST_INT_WDT || r == ESP_RST_TASK_WDT || r == ESP_RST_WDT;
}

void svy_crash_init(void)
{
    svy_crash_info_t info;
    memset(&info, 0, sizeof(info));
    info.this_boot = reset_was_crash(esp_reset_reason());

    if (esp_core_dump_image_check() == ESP_OK) {
        static esp_core_dump_summary_t sum;   /* ~300 B: keep it off the main stack */
        if (esp_core_dump_get_summary(&sum) == ESP_OK) {
            info.present = true;
            memcpy(info.task, sum.exc_task, sizeof(info.task));
            info.task[sizeof(info.task) - 1u] = '\0';
            info.pc = sum.exc_pc;
            info.exc_cause = sum.ex_info.exc_cause;
            info.exc_vaddr = sum.ex_info.exc_vaddr;
            const uint32_t depth = sum.exc_bt_info.depth < SVY_CRASH_BT_MAX ? sum.exc_bt_info.depth
                                                                           : SVY_CRASH_BT_MAX;
            info.bt_depth = (uint8_t)depth;
            info.bt_corrupted = sum.exc_bt_info.corrupted;
            memcpy(info.bt, sum.exc_bt_info.bt, depth * sizeof(info.bt[0]));
        }
    }

    if (info.present) {
        ESP_LOGW(TAG, "%s core dump: task '%s' pc 0x%08lx cause %lu vaddr 0x%08lx (%u frames%s)",
                 info.this_boot ? "crashed on the last run," : "stored", info.task,
                 (unsigned long)info.pc, (unsigned long)info.exc_cause, (unsigned long)info.exc_vaddr,
                 (unsigned)info.bt_depth, info.bt_corrupted ? ", corrupted" : "");
    } else if (info.this_boot) {
        ESP_LOGW(TAG, "reset after a crash, but no readable core dump");
    }
    taskENTER_CRITICAL(&s_lock);
    s_info = info;
    taskEXIT_CRITICAL(&s_lock);
}

void svy_crash_get(svy_crash_info_t *out)
{
    taskENTER_CRITICAL(&s_lock);
    *out = s_info;
    taskEXIT_CRITICAL(&s_lock);
}

esp_err_t svy_crash_erase(void)
{
    const esp_err_t err = esp_core_dump_image_erase();
    if (err == ESP_OK) {
        taskENTER_CRITICAL(&s_lock);
        s_info.present = false;
        taskEXIT_CRITICAL(&s_lock);
        ESP_LOGI(TAG, "core dump erased");
    }
    return err;
}

#ifndef SVY_BOARD_H
#define SVY_BOARD_H

/* Sixspan ESP32-S3-N16R8 pin and board constants. The single source of truth
 * for GPIOs; docs/pinout-esp32.md mirrors this table. */

#include "esp_err.h"
#include "esp_timer.h"

#include <stdbool.h>
#include <stdint.h>

#define SVY_BOARD_GPS_UART      1      /* UART1 */
#define SVY_BOARD_GPS_TX_GPIO   15     /* ESP TX -> GPS RX */
#define SVY_BOARD_GPS_RX_GPIO   16     /* GPS TX -> ESP RX */
#define SVY_BOARD_GPS_BAUD      115200u
#define SVY_BOARD_LED_GPIO      48     /* onboard WS2812 */
#define SVY_BOARD_BUTTON_GPIO   0      /* BOOT button, active low: Bluetooth on/off */

#define SVY_FW_VERSION "0.1.0"

/* BOOT button as an input with pull-up. GPIO0 is a strapping pin: holding it
 * during reset enters download mode, which is only read at reset. */
esp_err_t svy_board_button_init(void);
/* Raw level: true while the button is held. Debounce with svy_button. */
bool svy_board_button_down(void);

/* Monotonic milliseconds since boot; wraps after 49.7 days. Compare with
 * (uint32_t)(now - then). */
static inline uint32_t svy_uptime_ms(void)
{
    return (uint32_t)(esp_timer_get_time() / 1000);
}

#endif /* SVY_BOARD_H */

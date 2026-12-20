#ifndef SVY_LED_COLOR_H
#define SVY_LED_COLOR_H

/* Status LED colour from the payload state. Pure C, host-tested in
 * Tests/esp32/test_led_color.c; svy_led.c drives the LED.
 *
 * Dim colours (it is a drone, not a beacon): green = recording with fix,
 * yellow = recording without fix or waiting for GPS time, blue = no owner key,
 * red = error/full, off = idle. The colour blinks once per second so a frozen
 * loop is visible. While Bluetooth is on, the dark half of the blink is
 * magenta instead. */

#include "svy_recorder.h"

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    uint8_t r;
    uint8_t g;
    uint8_t b;
} svy_led_color_t;

/* lit: the bright half of the blink. */
svy_led_color_t svy_led_color(svy_rec_state_t rec, bool gps_fix, bool ble_on, bool lit);

#endif /* SVY_LED_COLOR_H */

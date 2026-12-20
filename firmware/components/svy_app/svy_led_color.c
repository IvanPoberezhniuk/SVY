#include "svy_led_color.h"

static const svy_led_color_t OFF = {0u, 0u, 0u};
static const svy_led_color_t GREEN = {0u, 12u, 0u};
static const svy_led_color_t YELLOW = {10u, 8u, 0u};
static const svy_led_color_t BLUE = {0u, 0u, 12u};
static const svy_led_color_t RED = {14u, 0u, 0u};
static const svy_led_color_t MAGENTA = {10u, 0u, 10u};

svy_led_color_t svy_led_color(svy_rec_state_t rec, bool gps_fix, bool ble_on, bool lit)
{
    if (!lit) {
        return ble_on ? MAGENTA : OFF;
    }
    switch (rec) {
    case SVY_REC_STATE_RECORDING: return gps_fix ? GREEN : YELLOW;
    case SVY_REC_STATE_NO_KEY: return BLUE;
    case SVY_REC_STATE_NO_TIME: return YELLOW;
    case SVY_REC_STATE_FULL:
    case SVY_REC_STATE_ERROR: return RED;
    case SVY_REC_STATE_OFF: return OFF;
    }
    return OFF;
}

/* Host tests for svy_led_color.c (status LED colours). */
#include "svy_led_color.h"

#include <assert.h>
#include <stdio.h>

static bool is(svy_led_color_t c, uint8_t r, uint8_t g, uint8_t b)
{
    return c.r == r && c.g == g && c.b == b;
}

int main(void)
{
    assert(is(svy_led_color(SVY_REC_STATE_RECORDING, true, false, true), 0u, 12u, 0u));
    assert(is(svy_led_color(SVY_REC_STATE_RECORDING, false, false, true), 10u, 8u, 0u));
    assert(is(svy_led_color(SVY_REC_STATE_NO_TIME, true, false, true), 10u, 8u, 0u));
    assert(is(svy_led_color(SVY_REC_STATE_NO_KEY, true, false, true), 0u, 0u, 12u));
    assert(is(svy_led_color(SVY_REC_STATE_FULL, true, false, true), 14u, 0u, 0u));
    assert(is(svy_led_color(SVY_REC_STATE_ERROR, true, false, true), 14u, 0u, 0u));
    assert(is(svy_led_color(SVY_REC_STATE_OFF, true, false, true), 0u, 0u, 0u));

    /* Dark half: off, or magenta while Bluetooth is on, whatever the state. */
    for (int s = SVY_REC_STATE_OFF; s <= SVY_REC_STATE_ERROR; ++s) {
        assert(is(svy_led_color((svy_rec_state_t)s, true, false, false), 0u, 0u, 0u));
        assert(is(svy_led_color((svy_rec_state_t)s, true, true, false), 10u, 0u, 10u));
    }
    /* Bluetooth does not change the bright half. */
    assert(is(svy_led_color(SVY_REC_STATE_RECORDING, true, true, true), 0u, 12u, 0u));

    puts("test_led_color: OK");
    return 0;
}

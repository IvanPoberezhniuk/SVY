#include "svy_led.h"

#include "svy_board.h"
#include "svy_led_color.h"

#include "esp_log.h"
#include "led_strip.h"

static const char *TAG = "led";

#define LED_RMT_HZ (10u * 1000u * 1000u)

static led_strip_handle_t s_led;   /* main task only; NULL = no LED */

void svy_led_init(void)
{
    const led_strip_config_t strip = {
        .strip_gpio_num = SVY_BOARD_LED_GPIO,
        .max_leds = 1,
    };
    const led_strip_rmt_config_t rmt = {.resolution_hz = LED_RMT_HZ};
    const esp_err_t err = led_strip_new_rmt_device(&strip, &rmt, &s_led);
    if (err != ESP_OK) {
        s_led = NULL;
        ESP_LOGW(TAG, "status LED unavailable: %s", esp_err_to_name(err));
    }
}

void svy_led_show(const svy_status_t *st, bool lit)
{
    if (s_led == NULL) {
        return;
    }
    const svy_led_color_t c = svy_led_color(st->rec.state, st->gps.status == SVY_GPS_FIX, st->ble_on, lit);
    (void)led_strip_set_pixel(s_led, 0, c.r, c.g, c.b);
    (void)led_strip_refresh(s_led);
}

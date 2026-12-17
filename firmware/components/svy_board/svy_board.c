#include "svy_board.h"

#include "driver/gpio.h"

esp_err_t svy_board_button_init(void)
{
    const gpio_config_t io = {
        .pin_bit_mask = 1ull << SVY_BOARD_BUTTON_GPIO,
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,   /* the board has one too; harmless */
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    return gpio_config(&io);
}

bool svy_board_button_down(void)
{
    return gpio_get_level(SVY_BOARD_BUTTON_GPIO) == 0;   /* active low */
}

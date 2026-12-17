idf_component_register(
    SRCS "svy_board.c" "svy_button.c"
    INCLUDE_DIRS "include"
    REQUIRES esp_timer
    PRIV_REQUIRES esp_driver_gpio
)

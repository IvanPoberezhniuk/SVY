idf_component_register(
    SRCS "svy_board.c" "svy_button.c" "svy_crash.c"
    INCLUDE_DIRS "include"
    REQUIRES esp_timer
    PRIV_REQUIRES esp_driver_gpio espcoredump esp_system
)

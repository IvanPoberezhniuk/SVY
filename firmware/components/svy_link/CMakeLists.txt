idf_component_register(
    SRCS "svy_link.c" "svy_frame.c"
    INCLUDE_DIRS "include"
    PRIV_REQUIRES svy_api svy_app svy_board esp_driver_uart esp_ringbuf log esp_system
)

idf_component_register(
    SRCS "main.c"
    INCLUDE_DIRS "."
    REQUIRES svy_app svy_ble svy_board svy_config svy_gps svy_link svy_radio svy_scanner svy_seal
             esp_system
)

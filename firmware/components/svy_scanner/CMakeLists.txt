idf_component_register(
    SRCS "svy_scanner.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_record
    PRIV_REQUIRES svy_board svy_gps svy_radio esp_wifi esp_event esp_system
)

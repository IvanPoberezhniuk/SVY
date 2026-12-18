idf_component_register(
    SRCS "svy_nmea.c" "svy_gps.c" "svy_gps_uart.c" "svy_ubx.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_board esp_driver_uart esp_driver_gpio esp_system
    PRIV_REQUIRES minmea
)

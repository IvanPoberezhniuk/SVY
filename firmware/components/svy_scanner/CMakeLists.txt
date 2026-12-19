idf_component_register(
    SRCS "svy_scanner.c" "svy_scan_util.c" "svy_scan_sched.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_record svy_gps
    PRIV_REQUIRES svy_board svy_config svy_radio esp_wifi esp_event esp_system
)

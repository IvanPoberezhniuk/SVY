idf_component_register(
    SRCS "svy_app.c" "svy_recorder.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_board svy_gps svy_scanner svy_survey svy_record svy_seal
    PRIV_REQUIRES svy_config esp_psram heap esp_system freertos
)

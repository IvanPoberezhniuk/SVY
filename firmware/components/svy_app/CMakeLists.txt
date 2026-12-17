idf_component_register(
    SRCS "svy_app.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_gps svy_scanner svy_survey svy_record
    PRIV_REQUIRES svy_board svy_config svy_seal esp_psram heap
)

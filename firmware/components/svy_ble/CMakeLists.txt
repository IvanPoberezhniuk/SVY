idf_component_register(
    SRCS "svy_ble.c" "svy_ble_status.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_app
    PRIV_REQUIRES svy_board svy_config svy_radio svy_record svy_seal svy_survey bt
)

idf_component_register(
    SRCS "svy_api.c" "svy_api_json.c"
    INCLUDE_DIRS "include"
    REQUIRES svy_app svy_survey
    PRIV_REQUIRES svy_board svy_config svy_record svy_scanner svy_seal espressif__cjson heap mbedtls
)

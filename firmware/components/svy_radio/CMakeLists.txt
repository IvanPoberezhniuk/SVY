idf_component_register(
    SRCS "svy_radio.c"
    INCLUDE_DIRS "include"
    REQUIRES esp_wifi esp_netif esp_event
)

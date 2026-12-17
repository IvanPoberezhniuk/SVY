# minmea, vendored unmodified from https://github.com/kosma/minmea
# (commit c43c9e7c5ed788122a9d8a5445679e1594f8a030, WTFPL, see COPYING).
# SVY uses only minmea_scan(); svy_gps computes unix time itself, so
# minmea_gettime()'s timegm() is mapped to mktime just to make it link.
idf_component_register(
    SRCS "minmea.c"
    INCLUDE_DIRS "."
)
target_compile_definitions(${COMPONENT_LIB} PRIVATE timegm=mktime)
target_compile_options(${COMPONENT_LIB} PRIVATE -Wno-unused-parameter)

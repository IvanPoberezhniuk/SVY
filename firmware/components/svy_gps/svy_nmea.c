#include "svy_nmea.h"

#include "minmea.h"

#include <string.h>

#define E7 10000000LL

static void count_error(svy_nmea_parser_t *parser)
{
    if (parser->error_count != UINT32_MAX) {
        parser->error_count++;
    }
}

static int hex_value(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

/* minmea_float (value / scale) -> integer scaled by 10^decimals, extra digits
 * truncated. False for an empty field (scale 0). */
static bool scaled(struct minmea_float f, unsigned decimals, int64_t *out)
{
    if (f.scale <= 0) {
        return false;
    }
    int64_t mul = 1;
    for (unsigned i = 0u; i < decimals; ++i) {
        mul *= 10;
    }
    /* |value| < 2^31 and mul <= 1e7: the product fits in int64. */
    *out = ((int64_t)f.value * mul) / f.scale;
    return true;
}

/* "ddmm.mmmmm"/"dddmm.mmmmm" + hemisphere -> deg * 1e7, integer only:
 * degrees = int part / 100, minutes (1e7 units) / 60. */
static bool to_coordinate(struct minmea_float value, char hemisphere,
                          char positive, char negative, int32_t max_deg, int32_t *out_e7)
{
    int64_t ddmm_e7;
    if (!scaled(value, 7u, &ddmm_e7) || ddmm_e7 < 0) {
        return false;
    }
    if (hemisphere != positive && hemisphere != negative) {
        return false;
    }
    const int64_t degrees = ddmm_e7 / (100LL * E7);
    const int64_t minutes_e7 = ddmm_e7 - degrees * 100LL * E7;
    if (degrees > max_deg || minutes_e7 >= 60LL * E7) {
        return false;
    }
    const int64_t e7 = degrees * E7 + (minutes_e7 + 30) / 60;
    if (e7 > (int64_t)max_deg * E7) {
        return false;
    }
    *out_e7 = (int32_t)(hemisphere == negative ? -e7 : e7);
    return true;
}

/* Valid time -> hhmmss and milliseconds. Invalid or empty: unchanged. */
static void apply_time(const struct minmea_time *t, svy_nmea_fix_t *fix)
{
    if (t->hours < 0 || t->hours > 23 || t->minutes < 0 || t->minutes > 59 ||
        t->seconds < 0 || t->seconds > 60 ||                /* 60 = leap second */
        t->microseconds < 0 || t->microseconds > 999999) {
        return;
    }
    fix->utc_hhmmss = (uint32_t)(t->hours * 10000 + t->minutes * 100 + t->seconds);
    fix->utc_ms = (uint16_t)(t->microseconds / 1000);
}

/* Day 1..31, month 1..12 -> ddmmyy. */
static bool to_date(const struct minmea_date *d, uint32_t *out)
{
    if (d->day < 1 || d->day > 31 || d->month < 1 || d->month > 12 ||
        d->year < 0 || d->year > 99) {
        return false;
    }
    *out = (uint32_t)(d->day * 10000 + d->month * 100 + d->year);
    return true;
}

static svy_nmea_event_t apply_gga(svy_nmea_fix_t *fix, const char *sentence)
{
    union minmea_type type;
    struct minmea_time time;
    struct minmea_float lat, lon, hdop, alt;
    char ns, ew;
    int quality, sats;
    /* $xxGGA,time,lat,N,lon,E,quality,sats,hdop,alt,... */
    if (!minmea_scan(sentence, "tTfcfciiff", &type, &time, &lat, &ns, &lon, &ew,
                     &quality, &sats, &hdop, &alt)) {
        return SVY_NMEA_ERROR;
    }
    if (quality < 0 || quality > 9) {
        return SVY_NMEA_ERROR;
    }
    apply_time(&time, fix);
    fix->satellites = sats >= 0 && sats <= 255 ? (uint8_t)sats : 0u;
    int64_t hdop_c;
    fix->hdop_centi = scaled(hdop, 2u, &hdop_c) && hdop_c >= 0 && hdop_c < 0xFFFF
                          ? (uint16_t)hdop_c : 0xFFFFu;
    fix->fix_quality = (uint8_t)quality;

    int32_t lat_e7, lon_e7;
    if (quality == 0 ||
        !to_coordinate(lat, ns, 'N', 'S', 90, &lat_e7) ||
        !to_coordinate(lon, ew, 'E', 'W', 180, &lon_e7)) {
        fix->has_fix = false;          /* keep the last known position */
        return SVY_NMEA_GGA;
    }
    fix->latitude_e7 = lat_e7;
    fix->longitude_e7 = lon_e7;
    int64_t alt_dm;
    if (scaled(alt, 1u, &alt_dm) && alt_dm > INT32_MIN && alt_dm < INT32_MAX) {
        fix->altitude_dm = (int32_t)alt_dm;
    }
    fix->has_fix = true;
    fix->has_position = true;
    return SVY_NMEA_GGA;
}

static svy_nmea_event_t apply_rmc(svy_nmea_fix_t *fix, const char *sentence)
{
    union minmea_type type;
    struct minmea_time time;
    struct minmea_float lat, lon, speed, course;
    struct minmea_date date;
    char status, ns, ew;
    /* $xxRMC,time,status,lat,N,lon,E,speed_kn,course,ddmmyy,... */
    if (!minmea_scan(sentence, "tTcfcfcffD", &type, &time, &status, &lat, &ns, &lon, &ew,
                     &speed, &course, &date)) {
        return SVY_NMEA_ERROR;
    }
    if (status != 'A' && status != 'V') {
        return SVY_NMEA_ERROR;
    }
    apply_time(&time, fix);
    uint32_t ddmmyy;
    fix->has_date = to_date(&date, &ddmmyy);
    if (fix->has_date) {
        fix->date_ddmmyy = ddmmyy;
    }
    fix->rmc_active = status == 'A';
    int32_t lat_e7, lon_e7;
    if (status != 'A' ||
        !to_coordinate(lat, ns, 'N', 'S', 90, &lat_e7) ||
        !to_coordinate(lon, ew, 'E', 'W', 180, &lon_e7)) {
        fix->has_fix = false;
        return SVY_NMEA_RMC;
    }
    fix->latitude_e7 = lat_e7;
    fix->longitude_e7 = lon_e7;
    int64_t milli_knots;
    if (scaled(speed, 3u, &milli_knots) && milli_knots >= 0) {
        /* 1 kn = 1.852 km/h -> km/h * 10 = mkn * 18.52 / 1000, rounded. */
        const int64_t dkmh = (milli_knots * 1852 + 50000) / 100000;
        fix->speed_dkmh = dkmh > 0xFFFF ? 0xFFFFu : (uint16_t)dkmh;
    }
    int64_t cdeg;
    if (scaled(course, 2u, &cdeg) && cdeg >= 0) {   /* empty course: unchanged */
        fix->course_cdeg = (uint16_t)(cdeg % 36000);
    }
    fix->has_fix = true;
    fix->has_position = true;
    return SVY_NMEA_RMC;
}

static bool type_is(const char *body, size_t length, const char *type)
{
    /* "GPGGA,", "GNRMC,", ...: two talker letters then the sentence type. */
    return length >= 6u && body[0] == 'G' && memcmp(&body[2], type, 3u) == 0 && body[5] == ',';
}

static svy_nmea_event_t finish_line(svy_nmea_parser_t *parser)
{
    /* line = "$GPGGA,...*hh"; body = line + 1. */
    const char *body = &parser->line[1];
    const char *star = memchr(body, '*', parser->length);
    if (star == NULL || (size_t)(star - body) + 3u != parser->length) {
        count_error(parser);
        return SVY_NMEA_ERROR;
    }
    const int hi = hex_value(star[1]);
    const int lo = hex_value(star[2]);
    uint8_t sum = 0u;
    for (const char *p = body; p < star; ++p) {
        sum ^= (uint8_t)*p;
    }
    if (hi < 0 || lo < 0 || sum != (uint8_t)((hi << 4) | lo)) {
        count_error(parser);
        return SVY_NMEA_ERROR;
    }
    parser->sentence_count++;

    const size_t body_len = (size_t)(star - body);
    svy_nmea_event_t event = SVY_NMEA_OTHER;
    if (type_is(body, body_len, "GGA")) {
        event = apply_gga(&parser->fix, parser->line);
    } else if (type_is(body, body_len, "RMC")) {
        event = apply_rmc(&parser->fix, parser->line);
    }
    if (event == SVY_NMEA_ERROR) {
        count_error(parser);
    }
    return event;
}

void svy_nmea_init(svy_nmea_parser_t *parser)
{
    if (parser == NULL) {
        return;
    }
    memset(parser, 0, sizeof(*parser));
    parser->line[0] = '$';
    parser->fix.hdop_centi = 0xFFFFu;
}

svy_nmea_event_t svy_nmea_push_byte(svy_nmea_parser_t *parser, uint8_t byte)
{
    if (parser == NULL) {
        return SVY_NMEA_NONE;
    }
    if (byte == '$') {                       /* (re)start; drops a partial line */
        parser->in_sentence = true;
        parser->length = 0u;
        return SVY_NMEA_NONE;
    }
    if (!parser->in_sentence) {
        return SVY_NMEA_NONE;
    }
    if (byte == '\r' || byte == '\n') {
        parser->in_sentence = false;
        parser->line[1u + parser->length] = '\0';
        return finish_line(parser);
    }
    if (byte < 0x20u || byte > 0x7eu) {      /* UBX/binary inside a line */
        parser->in_sentence = false;
        count_error(parser);
        return SVY_NMEA_ERROR;
    }
    if (parser->length >= SVY_NMEA_LINE_MAX) {
        parser->in_sentence = false;
        count_error(parser);
        return SVY_NMEA_ERROR;
    }
    parser->line[1u + parser->length++] = (char)byte;
    return SVY_NMEA_NONE;
}

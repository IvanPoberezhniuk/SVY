#include "svy_nmea.h"

#include "minmea.h"

#include <string.h>

#define E7 10000000LL

static void bump(uint32_t *counter)
{
    if (*counter != UINT32_MAX) {
        (*counter)++;
    }
}

static void count_error(svy_nmea_parser_t *parser, uint32_t *reason)
{
    bump(&parser->error_count);
    bump(reason);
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
    fix->hdop_centi = scaled(hdop, 2u, &hdop_c) && hdop_c >= 0 && hdop_c < SVY_DOP_NONE
                          ? (uint16_t)hdop_c : SVY_DOP_NONE;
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

/* ---- sky view (GSV / GSA) ------------------------------------------------ */

static uint8_t talker_system(const char *body)
{
    /* body = "GPGSV,..."; GN (combined) and unknown talkers -> 0. */
    switch (body[1]) {
    case 'P': return SVY_GNSS_GPS;
    case 'L': return SVY_GNSS_GLONASS;
    case 'A': return SVY_GNSS_GALILEO;
    case 'B': return SVY_GNSS_BEIDOU;
    case 'Q': return SVY_GNSS_QZSS;
    case 'I': return SVY_GNSS_NAVIC;
    default: return SVY_GNSS_UNKNOWN;
    }
}

#define FIELDS_MAX 24u

/* Splits "GPGSV,a,b,,c" (up to `end`) into the fields after the type:
 * starts[i], lens[i]. Returns the field count. */
static size_t split_fields(const char *body, const char *end, const char **starts, size_t *lens)
{
    size_t n = 0u;
    const char *p = memchr(body, ',', (size_t)(end - body));
    while (p != NULL && p < end && n < FIELDS_MAX) {
        const char *start = p + 1;
        const char *next = memchr(start, ',', (size_t)(end - start));
        const char *stop = next != NULL ? next : end;
        starts[n] = start;
        lens[n] = (size_t)(stop - start);
        n++;
        p = next;
    }
    return n;
}

/* Decimal integer field, optionally followed by ".ddd" (ignored).
 * FIELD_EMPTY / FIELD_BAD for an empty field / garbage (both below any
 * value a caller accepts). */
#define FIELD_EMPTY INT32_MIN
#define FIELD_BAD (INT32_MIN + 1)
static int32_t field_int(const char *s, size_t len)
{
    if (len == 0u) {
        return FIELD_EMPTY;
    }
    int32_t v = 0;
    bool neg = false;
    size_t i = 0u;
    if (s[0] == '-') {
        neg = true;
        i = 1u;
    }
    if (i == len) {
        return FIELD_BAD;
    }
    for (; i < len && s[i] != '.'; ++i) {
        if (s[i] < '0' || s[i] > '9' || v > 100000) {
            return FIELD_BAD;
        }
        v = v * 10 + (s[i] - '0');
    }
    for (size_t k = i + (i < len ? 1u : 0u); k < len; ++k) {
        if (s[k] < '0' || s[k] > '9') {
            return FIELD_BAD;
        }
    }
    return neg ? -v : v;
}

/* "1.23" -> 123 (hundredths), empty or garbage -> SVY_DOP_NONE. */
static uint16_t field_centi(const char *s, size_t len)
{
    uint32_t v = 0u;
    int frac = -1;
    if (len == 0u) {
        return SVY_DOP_NONE;
    }
    for (size_t i = 0u; i < len; ++i) {
        if (s[i] == '.' && frac < 0) {
            frac = 0;
        } else if (s[i] >= '0' && s[i] <= '9') {
            if (frac >= 2) continue;
            v = v * 10u + (uint32_t)(s[i] - '0');
            if (frac >= 0) frac++;
            if (v > 655340u) return SVY_DOP_NONE;
        } else {
            return SVY_DOP_NONE;
        }
    }
    for (int f = frac < 0 ? 0 : frac; f < 2; ++f) v *= 10u;
    return v < SVY_DOP_NONE ? (uint16_t)v : SVY_DOP_NONE;
}

static svy_nmea_event_t apply_gsv(svy_nmea_sky_t *sky, const char *body, const char *end)
{
    /* GSV,total,num,in_view,{prn,elev,az,cno} x 0..4[,signal] */
    const char *f[FIELDS_MAX];
    size_t l[FIELDS_MAX];
    const size_t n = split_fields(body, end, f, l);
    if (n < 3u) {
        return SVY_NMEA_ERROR;
    }
    const size_t sat_fields = n - 3u;
    const bool has_signal = sat_fields % 4u == 1u;
    if (sat_fields % 4u > 1u) {
        return SVY_NMEA_ERROR;
    }
    const int32_t total = field_int(f[0], l[0]);
    const int32_t num = field_int(f[1], l[1]);
    if (total < 1 || num < 1 || num > total) {
        return SVY_NMEA_ERROR;
    }
    int32_t signal = has_signal ? field_int(f[n - 1u], l[n - 1u]) : 0;
    if (signal < 0 || signal > 15) {
        signal = 0;
    }
    const uint8_t system = talker_system(body);

    if (num == 1) {
        /* First message of the group: drop the group's old satellites. */
        uint8_t keep = 0u;
        for (uint8_t i = 0u; i < sky->count; ++i) {
            const svy_nmea_sat_t *s = &sky->sats[i];
            if (s->system != system || s->signal_id != (uint8_t)signal) {
                sky->sats[keep++] = *s;
            }
        }
        sky->count = keep;
    }
    for (size_t k = 0u; k + 4u <= sat_fields - (has_signal ? 1u : 0u); k += 4u) {
        const size_t b = 3u + k;
        const int32_t prn = field_int(f[b], l[b]);
        const int32_t elev = field_int(f[b + 1u], l[b + 1u]);
        const int32_t az = field_int(f[b + 2u], l[b + 2u]);
        const int32_t cno = field_int(f[b + 3u], l[b + 3u]);
        if (prn <= 0 || prn > 999) {
            continue;          /* empty slot (",,,,") or garbage */
        }
        /* Update in place if already listed: when message 1 of a group is
         * lost, messages 2.. of the next cycle must not add a second copy. */
        svy_nmea_sat_t *s = NULL;
        for (uint8_t i = 0u; i < sky->count; ++i) {
            svy_nmea_sat_t *o = &sky->sats[i];
            if (o->prn == (uint16_t)prn && o->system == system && o->signal_id == (uint8_t)signal) {
                s = o;
                break;
            }
        }
        if (s == NULL) {
            if (sky->count >= SVY_NMEA_SKY_MAX) {
                if (sky->dropped != UINT32_MAX) sky->dropped++;
                continue;
            }
            s = &sky->sats[sky->count++];
        }
        s->prn = (uint16_t)prn;
        s->elevation_deg = elev >= -90 && elev <= 90 ? (int8_t)elev : SVY_SAT_NO_ELEVATION;
        s->azimuth_deg = az >= 0 && az <= 359 ? (uint16_t)az : (uint16_t)SVY_SAT_NO_AZIMUTH;
        s->cno_dbhz = cno > 0 && cno <= 99 ? (uint8_t)cno : 0u;
        s->system = system;
        s->signal_id = (uint8_t)signal;
    }
    return SVY_NMEA_GSV;
}

/* GN talker without a system field (NMEA < 4.10): guess from the PRN. */
static uint8_t system_from_prn(int32_t prn)
{
    if (prn >= 1 && prn <= 64) return SVY_GNSS_GPS;
    if (prn >= 65 && prn <= 96) return SVY_GNSS_GLONASS;
    return SVY_GNSS_UNKNOWN;
}

static svy_nmea_event_t apply_gsa(svy_nmea_parser_t *parser, const char *body, const char *end)
{
    /* GSA,mode1,mode2,prn x 12,pdop,hdop,vdop[,system] */
    svy_nmea_sky_t *sky = &parser->sky;
    const char *f[FIELDS_MAX];
    size_t l[FIELDS_MAX];
    const size_t n = split_fields(body, end, f, l);
    if (n < 17u) {
        return SVY_NMEA_ERROR;
    }
    const int32_t mode = field_int(f[1], l[1]);
    if (mode < 1 || mode > 3) {
        return SVY_NMEA_ERROR;
    }
    if (!parser->last_was_gsa) {
        sky->used_count = 0u;  /* first GSA of this epoch's run */
    }
    int32_t system = n >= 18u ? field_int(f[17], l[17]) : -1;
    if (system < 0 || system > 15) {
        system = talker_system(body);
    }
    for (size_t i = 2u; i < 14u; ++i) {
        const int32_t prn = field_int(f[i], l[i]);
        if (prn <= 0 || prn > 999 || sky->used_count >= SVY_NMEA_USED_MAX) {
            continue;
        }
        const uint8_t sys = system != SVY_GNSS_UNKNOWN ? (uint8_t)system : system_from_prn(prn);
        sky->used[sky->used_count].system = sys;
        sky->used[sky->used_count].prn = (uint16_t)prn;
        sky->used_count++;
    }
    sky->fix_mode = (uint8_t)mode;
    sky->pdop_centi = field_centi(f[14], l[14]);
    sky->vdop_centi = field_centi(f[16], l[16]);
    return SVY_NMEA_GSA;
}

bool svy_nmea_sat_used(const svy_nmea_sky_t *sky, uint8_t system, uint16_t prn)
{
    if (sky == NULL) {
        return false;
    }
    for (uint8_t i = 0u; i < sky->used_count; ++i) {
        if (sky->used[i].prn == prn && sky->used[i].system == system) {
            return true;
        }
    }
    return false;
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
        count_error(parser, &parser->err_checksum);
        return SVY_NMEA_ERROR;
    }
    const int hi = hex_value(star[1]);
    const int lo = hex_value(star[2]);
    uint8_t sum = 0u;
    for (const char *p = body; p < star; ++p) {
        sum ^= (uint8_t)*p;
    }
    if (hi < 0 || lo < 0 || sum != (uint8_t)((hi << 4) | lo)) {
        count_error(parser, &parser->err_checksum);
        return SVY_NMEA_ERROR;
    }
    parser->sentence_count++;

    const size_t body_len = (size_t)(star - body);
    svy_nmea_event_t event = SVY_NMEA_OTHER;
    if (type_is(body, body_len, "GGA")) {
        event = apply_gga(&parser->fix, parser->line);
    } else if (type_is(body, body_len, "RMC")) {
        event = apply_rmc(&parser->fix, parser->line);
    } else if (type_is(body, body_len, "GSV")) {
        event = apply_gsv(&parser->sky, body, star);
    } else if (type_is(body, body_len, "GSA")) {
        event = apply_gsa(parser, body, star);
    }
    parser->last_was_gsa = event == SVY_NMEA_GSA;
    if (event == SVY_NMEA_ERROR) {
        count_error(parser, &parser->err_format);
        const size_t n = body_len < sizeof(parser->last_bad) - 1u ? body_len : sizeof(parser->last_bad) - 1u;
        memcpy(parser->last_bad, body, n);
        parser->last_bad[n] = '\0';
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
    parser->fix.hdop_centi = SVY_DOP_NONE;
    parser->sky.pdop_centi = SVY_DOP_NONE;
    parser->sky.vdop_centi = SVY_DOP_NONE;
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
        count_error(parser, &parser->err_binary);
        return SVY_NMEA_ERROR;
    }
    if (parser->length >= SVY_NMEA_LINE_MAX) {
        parser->in_sentence = false;
        count_error(parser, &parser->err_long);
        return SVY_NMEA_ERROR;
    }
    parser->line[1u + parser->length++] = (char)byte;
    return SVY_NMEA_NONE;
}

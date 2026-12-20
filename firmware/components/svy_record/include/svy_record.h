#ifndef SVY_RECORD_H
#define SVY_RECORD_H

/* The 80-byte record of the sealed session log (docs/session-format.md).
 * Pure C, host-tested in Tests/esp32/test_record.c. */

#include <stdbool.h>
#include <stdint.h>

#define SVY_RECORD_SIZE 80u
#define SVY_SSID_MAX 32u
#define SVY_CHANNEL_MAX 13u            /* 2.4 GHz channels 1..13 (world-safe regdomain) */

typedef enum {
    SVY_REC_OBS = 1,
    SVY_REC_TRACK = 2,
    SVY_REC_MARK = 3,
} svy_record_type_t;

/* flags */
#define SVY_REC_F_POS_VALID   0x01u
#define SVY_REC_F_POS_INTERP  0x02u
#define SVY_REC_F_HIDDEN_SSID 0x04u
#define SVY_REC_F_TIME_VALID  0x08u
#define SVY_REC_F_ACTIVE_SCAN 0x10u

/* phy bits */
#define SVY_PHY_11B  0x01u
#define SVY_PHY_11G  0x02u
#define SVY_PHY_11N  0x04u
#define SVY_PHY_LR   0x08u
#define SVY_PHY_11AX 0x10u
#define SVY_PHY_WPS  0x20u
#define SVY_PHY_11A  0x40u
#define SVY_PHY_11AC 0x80u

typedef enum {
    SVY_AUTH_OPEN = 0,
    SVY_AUTH_WEP = 1,
    SVY_AUTH_WPA_PSK = 2,
    SVY_AUTH_WPA2_PSK = 3,
    SVY_AUTH_WPA_WPA2_PSK = 4,
    SVY_AUTH_WPA2_ENT = 5,
    SVY_AUTH_WPA3_PSK = 6,
    SVY_AUTH_WPA2_WPA3_PSK = 7,
    SVY_AUTH_WAPI_PSK = 8,
    SVY_AUTH_OWE = 9,
    SVY_AUTH_WPA3_ENT = 10,
    SVY_AUTH_WPA2_WPA3_ENT = 11,
    SVY_AUTH_WPA_ENT = 12,
    SVY_AUTH_DPP = 13,
    SVY_AUTH_OTHER = 255,
} svy_auth_t;

typedef enum {
    SVY_CIPHER_NONE = 0,
    SVY_CIPHER_WEP40 = 1,
    SVY_CIPHER_WEP104 = 2,
    SVY_CIPHER_TKIP = 3,
    SVY_CIPHER_CCMP = 4,
    SVY_CIPHER_TKIP_CCMP = 5,
    SVY_CIPHER_AES_CMAC128 = 6,
    SVY_CIPHER_SMS4 = 7,
    SVY_CIPHER_GCMP = 8,
    SVY_CIPHER_GCMP256 = 9,
    SVY_CIPHER_AES_GMAC128 = 10,
    SVY_CIPHER_AES_GMAC256 = 11,
    SVY_CIPHER_UNKNOWN = 15,
} svy_cipher_t;

/* Secondary channel of a 40 MHz AP, relative to the primary. */
typedef enum {
    SVY_SECOND_NONE = 0,
    SVY_SECOND_ABOVE = 1,
    SVY_SECOND_BELOW = 2,
} svy_second_t;

typedef struct {
    int32_t lat_e7;
    int32_t lon_e7;
    int32_t alt_dm;
    uint32_t unix_s;
    uint32_t uptime_ms;
    uint32_t seq;
    uint16_t ms;
    uint16_t hdop_centi;
    uint16_t speed_dkmh;
    uint16_t course_cdeg;
    uint8_t type;              /* svy_record_type_t */
    uint8_t flags;
    uint8_t channel;
    int8_t rssi;
    uint8_t auth;              /* svy_auth_t */
    uint8_t cipher;            /* low nibble pairwise, high nibble group */
    uint8_t phy;
    uint8_t sats;
    uint8_t ssid_len;
    uint8_t second;            /* svy_second_t */
    uint8_t bssid[6];
    uint8_t ssid[SVY_SSID_MAX];
} svy_record_t;

/* Serializes exactly SVY_RECORD_SIZE bytes. ssid_len is clamped to 32 and
 * the unused SSID tail is written as zeros. */
void svy_record_encode(const svy_record_t *rec, uint8_t out[SVY_RECORD_SIZE]);

/* Returns false for an unknown type or ssid_len > 32. */
bool svy_record_decode(const uint8_t in[SVY_RECORD_SIZE], svy_record_t *rec);

#endif /* SVY_RECORD_H */

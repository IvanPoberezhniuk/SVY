/* Host tests for svy_api_json.c: escaping, fixed-point, AP object, base64. */
#include "svy_api_json.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_escaping(void)
{
    char buf[128];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    const uint8_t ssid[] = {'a', '"', '\\', 0x01, 0xC3, 0xA9, 0xFF, 0xE2, 0x82, 'z', 0x7F};
    svy_json_bytes_str(&j, ssid, sizeof(ssid));
    /* é (C3 A9) passes through; 0xFF and the truncated E2 82 are escaped. */
    assert(!j.overflow);
    assert(strcmp(buf, "\"a\\\"\\\\\\u0001\xC3\xA9\\u00ff\\u00e2\\u0082z\\u007f\"") == 0);
}

static void test_overlong_and_surrogate_rejected(void)
{
    char buf[64];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    const uint8_t bad[] = {0xC0, 0xAF, 0xED, 0xA0, 0x80};
    svy_json_bytes_str(&j, bad, sizeof(bad));
    assert(strcmp(buf, "\"\\u00c0\\u00af\\u00ed\\u00a0\\u0080\"") == 0);
}

static void test_fixed(void)
{
    char buf[64];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    svy_json_fixed(&j, 504501233, 7u);
    svy_json_raw(&j, ",");
    svy_json_fixed(&j, -5, 7u);
    svy_json_raw(&j, ",");
    svy_json_fixed(&j, INT32_MIN, 7u);
    svy_json_raw(&j, ",");
    svy_json_fixed(&j, -42, 0u);
    assert(strcmp(buf, "50.4501233,-0.0000005,-214.7483648,-42") == 0);
}

static void test_overflow_keeps_nul(void)
{
    char buf[8];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    svy_json_raw(&j, "1234");
    svy_json_raw(&j, "5678");
    assert(j.overflow);
    assert(strcmp(buf, "1234") == 0);
    svy_json_printf(&j, "%d", 1);
    assert(strcmp(buf, "1234") == 0);
}

static void test_ap_object(void)
{
    svy_ap_t ap;
    memset(&ap, 0, sizeof(ap));
    const uint8_t bssid[6] = {0xa0, 0xb1, 0xc2, 0xd3, 0xe4, 0xf5};
    memcpy(ap.bssid, bssid, 6u);
    ap.used = 1u;
    ap.ssid_len = 4u;
    memcpy(ap.ssid, "Cafe", 4u);
    ap.channel = 6u;
    ap.auth = 3u;
    ap.cipher = 0x44u;
    ap.phy = 7u;
    ap.rssi_max = -58;
    ap.count = 3u;
    ap.first_unix = 100u;
    ap.last_unix = 200u;
    ap.seq = 9u;
    char buf[512];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    svy_json_ap(&j, &ap);
    assert(!j.overflow);
    assert(strcmp(buf, "{\"bssid\":\"a0:b1:c2:d3:e4:f5\",\"ssid\":\"Cafe\",\"hidden\":false,\"ch\":6,"
                       "\"auth\":3,\"cipher\":68,\"phy\":7,\"rssi\":-58,\"n\":3,\"first\":100,"
                       "\"last\":200,\"seq\":9,\"best\":null,\"est\":null}") == 0);

    ap.flags = SVY_AP_F_HAS_BEST;
    ap.best_lat_e7 = 504501300;
    ap.best_lon_e7 = 305234700;
    svy_json_init(&j, buf, sizeof(buf));
    svy_json_ap(&j, &ap);
    assert(strstr(buf, "\"best\":[50.4501300,30.5234700]") != NULL);
}

static void test_kid_latlon_dop(void)
{
    char buf[128];
    svy_json_t j;
    svy_json_init(&j, buf, sizeof(buf));
    const uint8_t kid[8] = {0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef};
    svy_json_kid(&j, kid);
    svy_json_raw(&j, ",");
    svy_json_latlon(&j, 504501233, -305234700);
    svy_json_raw(&j, ",");
    svy_json_dop(&j, 123u);
    svy_json_raw(&j, ",");
    svy_json_dop(&j, 0xFFFFu);
    assert(!j.overflow);
    assert(strcmp(buf, "\"0123456789abcdef\",[50.4501233,-30.5234700],1.23,null") == 0);
}

static void test_base64(void)
{
    const uint8_t data[] = {'f', 'o', 'o', 'b', 'a', 'r'};
    static const char *const enc[] = {"", "Zg==", "Zm8=", "Zm9v", "Zm9vYg==", "Zm9vYmE=", "Zm9vYmFy"};
    for (size_t n = 0u; n <= sizeof(data); ++n) {
        char out[16];
        assert(svy_base64_encode(data, n, out, sizeof(out)) == strlen(enc[n]));
        assert(strcmp(out, enc[n]) == 0);
        uint8_t back[8];
        assert(svy_base64_decode(enc[n], strlen(enc[n]), back, sizeof(back)) == n);
        assert(memcmp(back, data, n) == 0);
    }
    uint8_t back[8];
    assert(svy_base64_decode("Zm9", 3u, back, sizeof(back)) == SIZE_MAX);
    assert(svy_base64_decode("Zg=a", 4u, back, sizeof(back)) == SIZE_MAX);
    assert(svy_base64_decode("Zg==Zg==", 8u, back, sizeof(back)) == SIZE_MAX);
    assert(svy_base64_decode("Z!==", 4u, back, sizeof(back)) == SIZE_MAX);
    assert(svy_base64_decode("Zm9vYmFy", 8u, back, 5u) == SIZE_MAX);
    char small[4];
    assert(svy_base64_encode(data, 3u, small, sizeof(small)) == SIZE_MAX);
}

int main(void)
{
    test_escaping();
    test_overlong_and_surrogate_rejected();
    test_fixed();
    test_overflow_keeps_nul();
    test_ap_object();
    test_kid_latlon_dop();
    test_base64();
    puts("test_api_json: OK");
    return 0;
}

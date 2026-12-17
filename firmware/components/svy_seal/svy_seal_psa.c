#include "svy_seal.h"

#include "svy_le.h"

#include "esp_log.h"
#include "psa/crypto.h"
#include "sdkconfig.h"

#include <string.h>

static const char *TAG = "seal";

#define ECC_KEY_TYPE PSA_KEY_TYPE_ECC_KEY_PAIR(PSA_ECC_FAMILY_SECP_R1)
#define ECC_PUB_TYPE PSA_KEY_TYPE_ECC_PUBLIC_KEY(PSA_ECC_FAMILY_SECP_R1)
#define HKDF_ALG PSA_ALG_HKDF(PSA_ALG_SHA_256)

static esp_err_t psa_err(psa_status_t st, const char *what)
{
    if (st == PSA_SUCCESS) {
        return ESP_OK;
    }
    ESP_LOGE(TAG, "%s failed: %d", what, (int)st);
    return ESP_FAIL;
}

esp_err_t svy_seal_init(void)
{
    return psa_err(psa_crypto_init(), "psa_crypto_init");
}

esp_err_t svy_seal_key_id(const uint8_t owner_pub[SVY_SEAL_PUB_LEN], uint8_t kid[SVY_SEAL_KID_LEN])
{
    uint8_t digest[32];
    size_t len = 0u;
    const psa_status_t st = psa_hash_compute(PSA_ALG_SHA_256, owner_pub, SVY_SEAL_PUB_LEN,
                                             digest, sizeof(digest), &len);
    if (st != PSA_SUCCESS || len != sizeof(digest)) {
        return psa_err(st == PSA_SUCCESS ? PSA_ERROR_GENERIC_ERROR : st, "sha256");
    }
    svy_seal_key_id_from_sha256(digest, kid);
    return ESP_OK;
}

bool svy_seal_pub_is_valid(const uint8_t pub[SVY_SEAL_PUB_LEN])
{
    if (pub[0] != 0x04u) {
        return false;
    }
    psa_key_attributes_t attr = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_type(&attr, ECC_PUB_TYPE);
    psa_set_key_bits(&attr, 256);
    psa_set_key_algorithm(&attr, PSA_ALG_ECDH);
    psa_key_id_t id = PSA_KEY_ID_NULL;
    /* Import checks that the point is on the curve. */
    const psa_status_t st = psa_import_key(&attr, pub, SVY_SEAL_PUB_LEN, &id);
    psa_destroy_key(id);
    return st == PSA_SUCCESS;
}

/* ECDH with the owner key, then HKDF into a volatile AES-256-GCM key. The
 * shared secret and raw key bytes are wiped before returning. */
static esp_err_t derive_aes_key(psa_key_id_t eph, const uint8_t eph_pub[SVY_SEAL_PUB_LEN],
                                const uint8_t owner_pub[SVY_SEAL_PUB_LEN],
                                const uint8_t salt[SVY_SEAL_SALT_LEN], psa_key_id_t *aes)
{
    uint8_t z[32];
    uint8_t key[SVY_SEAL_KEY_LEN];
    uint8_t info[SVY_SEAL_INFO_LEN];
    size_t z_len = 0u;
    psa_status_t st = psa_raw_key_agreement(PSA_ALG_ECDH, eph, owner_pub, SVY_SEAL_PUB_LEN,
                                            z, sizeof(z), &z_len);
    if (st == PSA_SUCCESS && z_len != sizeof(z)) {
        st = PSA_ERROR_GENERIC_ERROR;
    }
    if (st == PSA_SUCCESS) {
        svy_seal_info(eph_pub, owner_pub, info);
        psa_key_derivation_operation_t op = PSA_KEY_DERIVATION_OPERATION_INIT;
        st = psa_key_derivation_setup(&op, HKDF_ALG);
        if (st == PSA_SUCCESS)
            st = psa_key_derivation_input_bytes(&op, PSA_KEY_DERIVATION_INPUT_SALT, salt, SVY_SEAL_SALT_LEN);
        if (st == PSA_SUCCESS)
            st = psa_key_derivation_input_bytes(&op, PSA_KEY_DERIVATION_INPUT_SECRET, z, sizeof(z));
        if (st == PSA_SUCCESS)
            st = psa_key_derivation_input_bytes(&op, PSA_KEY_DERIVATION_INPUT_INFO, info, sizeof(info));
        if (st == PSA_SUCCESS)
            st = psa_key_derivation_output_bytes(&op, key, sizeof(key));
        psa_key_derivation_abort(&op);
    }
    if (st == PSA_SUCCESS) {
        psa_key_attributes_t attr = PSA_KEY_ATTRIBUTES_INIT;
        psa_set_key_type(&attr, PSA_KEY_TYPE_AES);
        psa_set_key_bits(&attr, 256);
        psa_set_key_usage_flags(&attr, PSA_KEY_USAGE_ENCRYPT);
        psa_set_key_algorithm(&attr, PSA_ALG_GCM);
        st = psa_import_key(&attr, key, sizeof(key), aes);
    }
    svy_secure_zero(z, sizeof(z));
    svy_secure_zero(key, sizeof(key));
    return psa_err(st, "session key derivation");
}

esp_err_t svy_seal_begin(svy_seal_ctx_t *ctx, const uint8_t owner_pub[SVY_SEAL_PUB_LEN],
                         uint32_t session_id, uint32_t created_unix,
                         const uint8_t *fixed_eph_priv, const uint8_t *fixed_salt)
{
    memset(ctx, 0, sizeof(*ctx));
    svy_seal_header_t h;
    memset(&h, 0, sizeof(h));
    h.session_id = session_id;
    h.created_unix = created_unix;
    if (svy_seal_key_id(owner_pub, h.key_id) != ESP_OK) {
        return ESP_FAIL;
    }
    psa_status_t st = PSA_SUCCESS;
    if (fixed_salt != NULL) {
        memcpy(h.salt, fixed_salt, SVY_SEAL_SALT_LEN);
    } else {
        st = psa_generate_random(h.salt, SVY_SEAL_SALT_LEN);
    }

    psa_key_attributes_t attr = PSA_KEY_ATTRIBUTES_INIT;
    psa_set_key_type(&attr, ECC_KEY_TYPE);
    psa_set_key_bits(&attr, 256);
    psa_set_key_usage_flags(&attr, PSA_KEY_USAGE_DERIVE);
    psa_set_key_algorithm(&attr, PSA_ALG_ECDH);
    psa_key_id_t eph = PSA_KEY_ID_NULL;
    if (st == PSA_SUCCESS) {
        st = fixed_eph_priv != NULL ? psa_import_key(&attr, fixed_eph_priv, 32u, &eph)
                                    : psa_generate_key(&attr, &eph);
    }
    size_t pub_len = 0u;
    if (st == PSA_SUCCESS) {
        st = psa_export_public_key(eph, h.eph_pub, sizeof(h.eph_pub), &pub_len);
        if (st == PSA_SUCCESS && pub_len != SVY_SEAL_PUB_LEN) {
            st = PSA_ERROR_GENERIC_ERROR;
        }
    }
    psa_key_id_t aes = PSA_KEY_ID_NULL;
    esp_err_t err = psa_err(st, "ephemeral key");
    if (err == ESP_OK) {
        err = derive_aes_key(eph, h.eph_pub, owner_pub, h.salt, &aes);
    }
    /* The ephemeral private key is not needed again: without it (and
     * without the owner's private key) the session key cannot be rebuilt. */
    psa_destroy_key(eph);
    if (err != ESP_OK) {
        psa_destroy_key(aes);
        return err;
    }
    svy_seal_header_encode(&h, ctx->header);
    ctx->aes_key = (uint32_t)aes;
    ctx->open = true;
    return ESP_OK;
}

esp_err_t svy_seal_chunk(svy_seal_ctx_t *ctx, const uint8_t *plaintext, uint32_t len, bool final,
                         uint8_t *out, size_t out_capacity, size_t *out_len)
{
    if (!ctx->open || len > SVY_SEAL_CHUNK_MAX || (len % SVY_RECORD_SIZE) != 0u ||
        (len == 0u && !final) || out_capacity < SVY_SEAL_FRAME_LEN + len + SVY_SEAL_TAG_LEN) {
        return ESP_ERR_INVALID_ARG;
    }
    const uint32_t frame = svy_seal_frame(len, final);
    uint8_t nonce[SVY_SEAL_NONCE_LEN];
    uint8_t aad[SVY_SEAL_AAD_LEN];
    svy_seal_nonce(ctx->chunk_index, nonce);
    svy_seal_aad(ctx->header, ctx->chunk_index, frame, aad);
    svy_le_put_u32(out, frame);
    size_t ct_len = 0u;
    const psa_status_t st = psa_aead_encrypt((psa_key_id_t)ctx->aes_key, PSA_ALG_GCM, nonce, sizeof(nonce),
                                             aad, sizeof(aad), plaintext, len,
                                             out + SVY_SEAL_FRAME_LEN,
                                             out_capacity - SVY_SEAL_FRAME_LEN, &ct_len);
    if (st != PSA_SUCCESS || ct_len != len + SVY_SEAL_TAG_LEN) {
        return psa_err(st == PSA_SUCCESS ? PSA_ERROR_GENERIC_ERROR : st, "aead encrypt");
    }
    ctx->chunk_index++;
    *out_len = SVY_SEAL_FRAME_LEN + ct_len;
    return ESP_OK;
}

void svy_seal_end(svy_seal_ctx_t *ctx)
{
    if (ctx->aes_key != 0u) {
        psa_destroy_key((psa_key_id_t)ctx->aes_key);
    }
    svy_secure_zero(ctx, sizeof(*ctx));
}

#if CONFIG_SVY_SEAL_SELFTEST
#include "v1_vector.h"

esp_err_t svy_seal_selftest(void)
{
    svy_seal_ctx_t ctx;
    esp_err_t err = svy_seal_begin(&ctx, v1_owner_pub, V1_SESSION_ID, V1_CREATED_UNIX,
                                   v1_eph_priv, v1_salt);
    if (err != ESP_OK) {
        return err;
    }
    static uint8_t out[sizeof(v1_chunk0_sealed)];
    size_t out_len = 0u;
    const bool header_ok = memcmp(ctx.header, v1_header, sizeof(v1_header)) == 0;
    err = svy_seal_chunk(&ctx, v1_chunk0_plain, sizeof(v1_chunk0_plain), false, out, sizeof(out), &out_len);
    svy_seal_end(&ctx);
    if (err != ESP_OK) {
        return err;
    }
    if (!header_ok || out_len != sizeof(v1_chunk0_sealed) ||
        memcmp(out, v1_chunk0_sealed, out_len) != 0) {
        ESP_LOGE(TAG, "self-test MISMATCH (header %s)", header_ok ? "ok" : "differs");
        return ESP_ERR_INVALID_CRC;
    }
    ESP_LOGI(TAG, "self-test passed: PSA output matches Tests/vectors");
    return ESP_OK;
}
#else
esp_err_t svy_seal_selftest(void)
{
    return ESP_OK;
}
#endif

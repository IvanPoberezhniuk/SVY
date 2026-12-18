#ifndef SVY_APP_H
#define SVY_APP_H

/* Application hub: owns the live survey table, the 1 Hz track ring and the
 * recorder (sealed session writer). USB (svy_api) and BLE call only these functions,
 * so both control paths behave identically.
 *
 * Locks: survey (s_survey_lock), recorder (s_rec_lock). Sightings arrive in
 * the scanner task; the 1 Hz tick runs in the main task; queries come from
 * the USB link and NimBLE tasks.
 *
 * Recorder failure behaviour (docs/architecture.md):
 *   no owner key      -> NO_KEY, nothing written
 *   no GPS time       -> NO_TIME for up to 60 s, then record without it
 *   storage >= 98 %   -> close with FINAL, FULL
 *   write/crypto error-> zero key, ERROR, retry after 30 s */

#include "svy_gps_uart.h"
#include "svy_scanner.h"
#include "svy_survey.h"

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

typedef enum {
    SVY_REC_STATE_OFF = 0,
    SVY_REC_STATE_RECORDING = 1,
    SVY_REC_STATE_NO_KEY = 2,
    SVY_REC_STATE_NO_TIME = 3,
    SVY_REC_STATE_FULL = 4,
    SVY_REC_STATE_ERROR = 5,
} svy_rec_state_t;

typedef struct {
    svy_gps_snapshot_t gps;
    svy_scanner_stats_t scan;
    uint32_t survey_aps;
    uint32_t survey_seq;
    uint32_t survey_capacity;
    uint32_t survey_dropped;
    svy_rec_state_t rec_state;
    uint32_t rec_session;
    uint32_t rec_records;
    uint32_t rec_bytes;
    uint32_t rec_chunks;
    uint32_t rec_elapsed_s;   /* seconds since the session opened; 0 when not recording */
    bool key_set;
    uint8_t key_id[8];
    uint32_t storage_total;
    uint32_t storage_used;
    bool usb_attached;
    uint32_t usb_rx_frames;
    uint32_t usb_rx_errors;
    bool ble_on;
    bool ble_connected;
    uint32_t uptime_ms;
} svy_status_t;

typedef struct {
    int32_t lat_e7;
    int32_t lon_e7;
    uint32_t unix_s;
    uint32_t seq;
    uint8_t fix;
} svy_track_pt_t;

esp_err_t svy_app_init(void);

/* Scanner sink. */
void svy_app_on_sighting(const svy_record_t *obs);
/* 1 Hz from the main task: track point, chunk flush, recorder state. */
void svy_app_tick(void);

esp_err_t svy_app_scan(bool run);
esp_err_t svy_app_record(bool run);        /* true: (re)open a new session */
/* false: every svy_app_record(true) is refused (ESP_ERR_INVALID_STATE) and the
 * recorder shows `error`. Set after a failed seal self-test, before any
 * control path (USB, BLE, autostart) is up. */
void svy_app_set_recording_allowed(bool allowed);
esp_err_t svy_app_mark(void);
void svy_app_survey_clear(void);
esp_err_t svy_app_set_owner_key(const uint8_t pub[65]);
void svy_app_set_ble_state(bool on, bool connected);
void svy_app_set_usb_state(bool attached, uint32_t rx_frames, uint32_t rx_errors);

void svy_app_status(svy_status_t *out);
bool svy_app_session_is_open(uint32_t id);

/* Survey access for serialisers: hold the lock while using the pointers. */
void svy_app_survey_lock(void);
void svy_app_survey_unlock(void);
const svy_survey_t *svy_app_survey(void);

/* Copies track points with seq > since (oldest first), returns the count. */
uint32_t svy_app_track_since(uint32_t since, svy_track_pt_t *out, uint32_t max, uint32_t *latest_seq);

#endif /* SVY_APP_H */

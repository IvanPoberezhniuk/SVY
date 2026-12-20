#ifndef SVY_APP_H
#define SVY_APP_H

/* Application hub: owns the live survey table, the 1 Hz track ring and the
 * recorder (sealed session writer). USB (svy_api) and BLE call only these functions,
 * so both control paths behave identically.
 *
 * Tasks and locks: sightings arrive in the scanner task, which updates the
 * survey (s_survey_lock) and only enqueues the record. The "svy_writer" task
 * drains the queue into the recorder and runs its 1 Hz tick; sealing and
 * fsync happen there, under s_rec_lock. Control paths (USB link, BLE via the
 * main task) take s_rec_lock briefly; status reads a published snapshot and
 * never waits for a write. The main task's 1 Hz tick feeds the track ring.
 *
 * Recorder failure behaviour: see svy_recorder.h. A full record queue (the
 * writer stalled > ~1 s) drops records and counts them (rec_dropped). */

#include "svy_crash.h"
#include "svy_gps_uart.h"
#include "svy_recorder.h"
#include "svy_scanner.h"
#include "svy_survey.h"

#include "esp_err.h"

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    svy_gps_snapshot_t gps;
    svy_scanner_stats_t scan;
    uint32_t survey_aps;
    uint32_t survey_seq;
    uint32_t survey_capacity;
    uint32_t survey_dropped;
    bool survey_full;         /* survey_aps >= survey_capacity */
    svy_recorder_status_t rec;
    uint32_t rec_dropped;     /* records lost to a full writer queue, since boot */
    bool key_set;
    uint8_t key_id[SVY_SEAL_KID_LEN];
    uint32_t storage_total;
    uint32_t storage_used;
    uint8_t storage_pct;      /* used / total; 0 when storage is not mounted */
    bool usb_attached;
    uint32_t usb_rx_frames;
    uint32_t usb_rx_errors;
    bool ble_on;
    bool ble_connected;
    svy_crash_info_t crash;   /* stored core dump summary */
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
/* 1 Hz from the main task: track ring point (the writer task records the
 * track record and runs the recorder on its own 1 Hz tick). */
void svy_app_tick(void);

/* ESP_ERR_INVALID_STATE when scanning cannot run (Wi-Fi init failed). */
esp_err_t svy_app_scan(bool run);
/* true: close any open session; a new one opens on the writer's next tick
 * (<= 1 s). The change shows in the status snapshot right away. */
esp_err_t svy_app_record(bool run);
/* false: every svy_app_record(true) is refused (ESP_ERR_INVALID_STATE) and the
 * recorder shows `error`. Set after a failed seal self-test, before any
 * control path (USB, BLE, autostart) is up. */
void svy_app_set_recording_allowed(bool allowed);
esp_err_t svy_app_mark(void);
void svy_app_survey_clear(void);
esp_err_t svy_app_set_owner_key(const uint8_t pub[SVY_SEAL_PUB_LEN]);
void svy_app_set_ble_state(bool on, bool connected);
void svy_app_set_usb_state(bool attached, uint32_t rx_frames, uint32_t rx_errors);

void svy_app_status(svy_status_t *out);
/* One-line summary to the log. */
void svy_app_log_status(const svy_status_t *st);
bool svy_app_session_is_open(uint32_t id);

/* Survey access for serialisers: hold the lock while using the pointers. */
void svy_app_survey_lock(void);
void svy_app_survey_unlock(void);
const svy_survey_t *svy_app_survey(void);

/* Copies track points with seq > since (oldest first), returns the count. */
uint32_t svy_app_track_since(uint32_t since, svy_track_pt_t *out, uint32_t max, uint32_t *latest_seq);

#endif /* SVY_APP_H */

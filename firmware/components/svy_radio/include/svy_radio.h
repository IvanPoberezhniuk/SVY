#ifndef SVY_RADIO_H
#define SVY_RADIO_H

/* Wi-Fi bring-up for scanning only. The radio runs in STA mode and never
 * connects to, or associates with, anything: the payload has no network of
 * its own (the SoftAP was removed 2026-12-17, see svy-project-plan), so the
 * scanner owns the Wi-Fi side of the radio all the time. BLE still shares
 * the 2.4 GHz radio through the coexistence arbiter.
 *
 * svy_radio_lock() serialises esp_wifi calls with the scanner, which holds
 * it for one channel scan.
 *
 * Failure behaviour: an esp_wifi init failure is fatal for scanning and is
 * returned to main (which keeps GPS, USB and BLE running and reports it). */

#include "esp_err.h"

#include <stdbool.h>
#include <stddef.h>

esp_err_t svy_radio_init(void);
bool svy_radio_up(void);

/* "SVY-xxxx" from the last two bytes of the base MAC: the BLE name. */
void svy_radio_device_name(char *out, size_t size);

void svy_radio_lock(void);
void svy_radio_unlock(void);

#endif /* SVY_RADIO_H */

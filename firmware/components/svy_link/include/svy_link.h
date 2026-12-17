#ifndef SVY_LINK_H
#define SVY_LINK_H

/* USB link on UART0 / CH343 (docs/link-protocol.md): request/response with
 * svy_api, 1 Hz EVT_STATUS and forwarded log lines while a host is
 * attached.
 *
 * The ESP-IDF console is on the native USB-Serial-JTAG port (sdkconfig), so
 * nothing else writes to UART0 after boot. svy_link_start() also installs a
 * log hook that copies every log line into a 4 KB ring buffer, sent as
 * EVT_LOG frames while attached (lossy).
 *
 * Failure behaviour: bad frames are counted (status link.rx_errors) and
 * dropped; requests are handled one at a time in the link task, others wait
 * in the 2 KB UART RX buffer; a host that disappears mid-response only costs
 * the time to drain the TX buffer. */

#include "esp_err.h"

esp_err_t svy_link_start(void);

#endif /* SVY_LINK_H */

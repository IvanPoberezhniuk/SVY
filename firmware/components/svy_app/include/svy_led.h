#ifndef SVY_LED_H
#define SVY_LED_H

/* Status LED on the board (colours: svy_led_color.h). Main task only.
 *
 * Failure behaviour: the LED is optional. If the driver does not start, it is
 * logged and svy_led_show does nothing. */

#include "svy_app.h"

#include <stdbool.h>

void svy_led_init(void);
void svy_led_show(const svy_status_t *st, bool lit);

#endif /* SVY_LED_H */

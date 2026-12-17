#ifndef SVY_BUTTON_H
#define SVY_BUTTON_H

/* Debounced press detection for the BOOT button (pure C, host-tested).
 * Feed one raw sample per main-loop step (50 ms). A press counts after
 * SVY_BUTTON_STABLE consecutive "down" samples and fires once; the button
 * must be seen up for SVY_BUTTON_STABLE samples before the next press.
 * A button held at start-up does not fire until it is released and pressed
 * again. */

#include <stdbool.h>
#include <stdint.h>

#define SVY_BUTTON_STABLE 2u           /* 2 x 50 ms = 100 ms */

typedef struct {
    uint8_t count;                     /* consecutive samples differing from `down` */
    bool down;                         /* debounced state */
    bool armed;                        /* seen released since start */
} svy_button_t;

void svy_button_init(svy_button_t *b);
/* Returns true exactly once per debounced press. */
bool svy_button_update(svy_button_t *b, bool raw_down);

#endif /* SVY_BUTTON_H */

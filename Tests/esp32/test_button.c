/* Host tests for svy_button.c (BOOT button debounce). */
#include "svy_button.h"

#include <assert.h>
#include <stdio.h>

/* Feeds a sample string ('1' = down, '0' = up); returns the number of presses. */
static int feed(svy_button_t *b, const char *s)
{
    int presses = 0;
    for (; *s != '\0'; ++s) {
        if (svy_button_update(b, *s == '1')) presses++;
    }
    return presses;
}

int main(void)
{
    svy_button_t b;

    svy_button_init(&b);
    assert(feed(&b, "0000") == 0);
    assert(feed(&b, "1") == 0);            /* one sample is not a press */
    assert(feed(&b, "1") == 1);            /* second one is */
    assert(feed(&b, "11111111") == 0);     /* holding fires once */
    assert(feed(&b, "00") == 0);
    assert(feed(&b, "11") == 1);           /* next press */

    svy_button_init(&b);                   /* bounce: 1 0 1 0 never stable */
    assert(feed(&b, "000101010") == 0);

    svy_button_init(&b);                   /* glitch while held does not re-fire */
    assert(feed(&b, "0011011") == 1);

    svy_button_init(&b);                   /* held at start-up: ignored until released */
    assert(feed(&b, "111111") == 0);
    assert(feed(&b, "0011") == 1);

    puts("test_button: OK");
    return 0;
}

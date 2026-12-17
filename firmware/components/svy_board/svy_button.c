#include "svy_button.h"

void svy_button_init(svy_button_t *b)
{
    b->count = 0u;
    b->down = false;
    b->armed = false;
}

bool svy_button_update(svy_button_t *b, bool raw_down)
{
    if (raw_down == b->down) {
        b->count = 0u;
        if (!raw_down) {
            b->armed = true;
        }
        return false;
    }
    if (++b->count < SVY_BUTTON_STABLE) {
        return false;
    }
    b->count = 0u;
    b->down = raw_down;
    if (!raw_down) {
        b->armed = true;
        return false;
    }
    return b->armed;
}

// Side effects that run once at start-up, outside React.

import { loadOui } from '@/core/survey/oui';
import { store } from '@/store';

export function boot(): void {
  // Dev: ?mock connects to the in-browser fake payload straight away.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) {
    void store.connect('mock').catch(() => undefined);
  }
  // Vendor names are optional; load them when the page is idle and redraw.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 500));
  idle(() => void loadOui().then(() => store.status && store.setStatus(store.status)));
}

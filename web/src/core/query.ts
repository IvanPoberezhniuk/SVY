// TanStack Query client for the device API (core/api.ts). Requests go one
// at a time over the link, so: no automatic retries (the views show the
// error and offer Retry) and no refetch on window focus. Query keys carry
// the link, so a new connection fetches again.

import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

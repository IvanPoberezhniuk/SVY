// SVY web app entry: theme (re-applied on a colour theme change) -> React root -> start-up side effects.

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/app';
import { boot } from '@/app/boot';
import { queryClient } from '@/core/query';
import { applyTheme, subscribeAccent } from '@/theme';
import '@/theme/global.css';

applyTheme();
subscribeAccent(() => applyTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

boot();

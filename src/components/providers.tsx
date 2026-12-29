'use client';

import { DirectionProvider } from '@base-ui/react/direction-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';

export function Providers({ children, dir, nonce }: { children: ReactNode; dir: 'rtl' | 'ltr'; nonce?: string }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }));
  return (
    <DirectionProvider direction={dir}>
      <ThemeProvider attribute='class' defaultTheme='light' enableSystem disableTransitionOnChange nonce={nonce}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
        <Toaster dir={dir} />
      </ThemeProvider>
    </DirectionProvider>
  );
}

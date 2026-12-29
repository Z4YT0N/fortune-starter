'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';

/** Changes the list by changing the address; the server then answers with the new rows. */
export function useListUrl() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const go = (query: string) => start(() => router.replace(query ? `${path}?${query}` : path, { scroll: false }));
  return {
    pending,
    params,
    /** Null or empty removes a value. Anything but the page itself goes back to page one. */
    set: (changes: Record<string, string | string[] | null>) => {
      const next = new URLSearchParams(params);
      if (!('page' in changes)) next.delete('page');
      for (const [key, value] of Object.entries(changes)) {
        const text = Array.isArray(value) ? value.join(',') : value;
        if (text) next.set(key, text);
        else next.delete(key);
      }
      go(next.toString());
    },
    replace: go
  };
}

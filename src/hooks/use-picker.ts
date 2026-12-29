'use client';

import { useQuery } from '@tanstack/react-query';
import { useDebounce } from './use-debounce';

/** Suggestions for a search field from `/api/pickers/<name>`. */
export function usePicker<T>(name: string, q: string, enabled: boolean) {
  const query = useDebounce(q.trim(), 200);
  return useQuery<T[]>({
    queryKey: ['picker', name, query],
    enabled,
    placeholderData: (previous) => previous,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/pickers/${name}?q=${encodeURIComponent(query)}`, { signal });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    }
  });
}

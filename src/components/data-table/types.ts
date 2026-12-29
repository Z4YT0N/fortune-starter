import type { ReactNode } from 'react';
import type { ListState } from '@/core/lists/state';

export type Column<Row> = {
  /** Also the name used for sorting and hiding. */
  key: string;
  label: string;
  cell: (row: Row) => ReactNode;
  sortable?: boolean;
  /**
   * Numbers sit on the right in both directions. Their digits run left to right even in Arabic, so only
   * then do the decimals line up under each other.
   */
  align?: 'number';
  /** Cannot be hidden. */
  fixed?: boolean;
  /**
   * Place on a phone, where a row becomes two lines: `title` and `value` on the first, `meta` on the
   * second. Columns without a place are left out there.
   */
  phone?: 'title' | 'value' | 'meta';
  className?: string;
};

export type Filter =
  | { key: string; label: string; kind: 'choice'; options: { value: string; label: string }[]; single?: boolean }
  | { key: string; label: string; kind: 'day' }
  | { key: string; label: string; kind: 'switch' };

export type SavedView = { id: string; name: string; query: string };

export type ListData<Row> = { rows: Row[]; total: number; state: ListState };

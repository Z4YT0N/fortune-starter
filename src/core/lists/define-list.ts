import 'server-only';
import { and, asc, desc, inArray, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { Context } from '../context/context';
import { withOrg } from '../context/context';
import type { Tx } from '../db/client';
import { parseListState, type ListState } from './state';

export type ExportColumn<Row> = {
  /** Message key of the heading, for example `customers.fields.name`. */
  label: string;
  /** `text` translates a message key, for example a status. It gives back the key when there is no such text. */
  value: (row: Row, text: (key: string) => string) => string | number | null | undefined;
  /** Numbers and days (`2026-01-31`) stay what they are in Excel, so they can be added up and sorted. */
  type?: 'text' | 'number' | 'money' | 'day';
  width?: number;
};

type Query = { where: SQL | undefined; orderBy: SQL[]; limit: number; offset: number };

export type ListDefinition<Row = unknown> = {
  key: string;
  permission: string;
  id: AnyColumn;
  /** Column keys the list can be sorted by. */
  sortable: Record<string, AnyColumn | SQL>;
  defaultSort: string;
  /** Turns the chosen values into a condition. Return undefined for values that make no sense. */
  filters?: Record<string, (values: string[], ctx: Context) => SQL | undefined>;
  /** A `search_text` column: normalised Arabic and Latin text with a trigram index. */
  search: AnyColumn | SQL;
  /** Always applied, for example to leave out archived rows unless they are asked for. */
  base?: (state: ListState, ctx: Context) => SQL | undefined;
  rows: (tx: Tx, query: Query, ctx: Context) => Promise<Row[]>;
  count: (tx: Tx, where: SQL | undefined) => Promise<number>;
  export: ExportColumn<Row>[];
};

// Rows of different lists have nothing in common; each list is typed where it is defined.
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyList = ListDefinition<any>;

/** One definition gives a list its page, its Excel export and its limits. */
export const defineList = <Row>(definition: ListDefinition<Row>) => definition;

/** Every word must occur. `normalize_text` makes أحمد and احمد the same. */
export const matches = (column: AnyColumn | SQL, q: string) =>
  and(
    ...q
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6)
      .map((word) => sql`${column} like '%' || replace(replace(replace(app.normalize_text(${word}), '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%'`)
  );

const conditions = (list: AnyList, state: ListState, ctx: Context) =>
  and(
    list.base?.(state, ctx),
    state.q ? matches(list.search, state.q) : undefined,
    ...Object.entries(state.filters).map(([name, values]) => list.filters?.[name]?.(values, ctx))
  );

const ordering = (list: AnyList, sort: string) => {
  const column = list.sortable[sort.replace(/^-/, '')];
  // The id makes the order complete, so a row never appears on two pages.
  return sort.startsWith('-') ? [sql`${desc(column)} nulls last`, desc(list.id)] : [sql`${asc(column)} nulls last`, asc(list.id)];
};

export const readListState = <Row>(list: ListDefinition<Row>, search: Record<string, string | string[] | undefined>) =>
  parseListState(search, {
    sortable: Object.keys(list.sortable),
    filters: Object.keys(list.filters ?? {}),
    defaultSort: list.defaultSort
  });

export async function loadList<Row>(ctx: Context, list: ListDefinition<Row>, search: Record<string, string | string[] | undefined>) {
  const state = readListState(list, search);
  const definition = list as AnyList;
  const where = conditions(definition, state, ctx);
  return withOrg(ctx, async (tx) => {
    const total = await list.count(tx, where);
    const page = Math.min(state.page, Math.max(1, Math.ceil(total / state.size)));
    const rows = await list.rows(tx, { where, orderBy: ordering(definition, state.sort), limit: state.size, offset: (page - 1) * state.size }, ctx);
    return { rows, total, state: { ...state, page } };
  });
}

export const EXPORT_LIMIT = 10_000;

/** The same rows as on screen, all pages, for Excel. */
export function loadForExport<Row>(ctx: Context, list: ListDefinition<Row>, search: Record<string, string | string[] | undefined>, ids?: string[]) {
  const state = readListState(list, search);
  const definition = list as AnyList;
  const where = and(conditions(definition, state, ctx), ids?.length ? inArray(list.id, ids) : undefined);
  return withOrg(ctx, (tx) => list.rows(tx, { where, orderBy: ordering(definition, state.sort), limit: EXPORT_LIMIT, offset: 0 }, ctx));
}

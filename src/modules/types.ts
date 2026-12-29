import type { ReactNode } from 'react';
import type { Context } from '@/core/context/context';
import type { Tx } from '@/core/db/client';
import type { DocumentSource } from '@/core/documents/serve';
import type { DailySchedule } from '@/core/jobs/schedule';
import type { JobDefinition } from '@/core/jobs/jobs';
import type { AnyList } from '@/core/lists/define-list';

export type SearchHit = { id: string; title: string; subtitle?: string | null; href: string };

/** The server side of a module. Every part is optional. */
export type ModuleServer = {
  /** Global search. Runs only for people who hold the permission. */
  search?: { group: string; permission: string; find: (tx: Tx, q: string, ctx: Context) => Promise<SearchHit[]> }[];
  /** Lists that can be exported to Excel. */
  lists?: AnyList[];
  /** Printable documents by type: /api/documents/<type>/<id>. */
  documents?: Record<string, DocumentSource>;
  jobs?: JobDefinition[];
  schedules?: DailySchedule[];
  /** Records that files can be attached to: does this one exist for the current person? */
  fileScopes?: Record<string, (tx: Tx, entityId: string) => Promise<boolean>>;
  /** Blocks of the overview page, in order of `order`. */
  overview?: { key: string; permission: string; order: number; render: (props: { ctx: Context }) => ReactNode | Promise<ReactNode> }[];
  /** Sections of the settings page. */
  settings?: { key: string; label: string; render: (props: { ctx: Context }) => ReactNode | Promise<ReactNode> }[];
  /** Blocks other modules show on a customer's page. */
  customerPanels?: { key: string; permission: string; render: (props: { ctx: Context; customerId: string }) => ReactNode | Promise<ReactNode> }[];
  /** Kinds of numbered documents, with the prefix guards.sql gives them until somebody changes it. */
  numbering?: { kind: string; prefix: string }[];
  /** Rows a new organisation needs before the module can be used. */
  setup?: (tx: Tx, orgId: string) => Promise<void>;
};

/** What `pnpm db:seed` gives to the `seed.ts` of each module, in menu order. */
export type Demo = {
  me: { userId: string; orgId: string };
  ctx: Pick<Context, 'org' | 'user'>;
  today: string;
  /** Repeatable: the same data on every run. */
  random: () => number;
  pick: <T>(items: readonly T[]) => T;
  between: (from: number, to: number) => number;
  /** Runs SQL as the database owner, for what the app itself is not allowed to do. */
  asOwner: <Row extends Record<string, unknown>>(sql: string, values?: unknown[]) => Promise<Row[]>;
};

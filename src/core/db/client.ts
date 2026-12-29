import { AsyncLocalStorage } from 'node:async_hooks';
import { drizzle, type NodePgDatabase, type NodePgTransaction } from 'drizzle-orm/node-postgres';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { env } from '../../config/env';
import * as schema from './schema';

type Schema = typeof schema;
export type Tx = NodePgTransaction<Schema, ExtractTablesWithRelations<Schema>>;

const globals = globalThis as { __pool?: pg.Pool };

function pool() {
  globals.__pool ??= new pg.Pool({
    connectionString: env().DATABASE_URL,
    max: env().DATABASE_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });
  return globals.__pool;
}

let handle: NodePgDatabase<Schema> | undefined;

/**
 * The connection without an identity: tenant tables look empty through it. For the auth library, the job
 * runner and health checks. Everything else goes through `withContext`.
 */
export function rawDb() {
  handle ??= drizzle(pool(), { schema });
  return handle;
}

export type DbIdentity = {
  userId?: string;
  orgId?: string;
  /** Work done by the server itself: jobs and verified webhooks. Passes every permission check. */
  system?: boolean;
};

/**
 * True while a transaction is open. Asking the pool for a second connection meanwhile can stop the whole app:
 * enough requests at once would each hold one connection and wait for another. So it is an error at once, not
 * only under load.
 */
const open = new AsyncLocalStorage<true>();
export function assertNoOpenTransaction(what: string) {
  if (open.getStore()) throw new Error(`${what} inside a transaction would take a second database connection. Use the given \`tx\`, or do it before or after.`);
}

/**
 * Runs `work` in one transaction that carries the identity row-level security relies on. Use only `tx`
 * inside. The settings are local to the transaction, so a pooled connection never keeps them.
 *
 * `snapshot` reads everything as it was at one moment, for a document that is put together from several queries.
 */
export function withContext<T>(identity: DbIdentity, work: (tx: Tx) => Promise<T>, options: { snapshot?: boolean } = {}): Promise<T> {
  assertNoOpenTransaction('withContext');
  const transaction = async (tx: Pick<Tx, 'execute'>) => {
    await tx.execute(sql`select
      set_config('app.user_id', ${identity.userId ?? ''}, true),
      set_config('app.org_id', ${identity.orgId ?? ''}, true),
      set_config('app.system', ${identity.system ? 'on' : ''}, true)`);
    return work(tx as unknown as Tx);
  };
  return rawDb().transaction(
    (tx) => open.run(true, () => transaction(tx)),
    options.snapshot ? { isolationLevel: 'repeatable read', accessMode: 'read only' } : undefined
  );
}

/** Stops the server when it is connected as a role that row-level security does not apply to. */
export async function assertRestrictedRole() {
  const { rows } = await rawDb().execute<{ unsafe: boolean; name: string }>(sql`
    select current_user as name,
      (r.rolsuper or r.rolbypassrls or not pg_has_role(current_user, 'app_user', 'usage')
        or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                   where n.nspname = 'public' and c.relkind = 'r' and pg_has_role(current_user, c.relowner, 'usage'))) as unsafe
    from pg_roles r where r.rolname = current_user`);
  if (!rows[0] || rows[0].unsafe) {
    throw new Error(
      `DATABASE_URL connects as "${rows[0]?.name}", which can bypass row-level security. ` +
        'Use the restricted login that `pnpm db:migrate` creates, not the database owner.'
    );
  }
}

export async function closeDb() {
  await globals.__pool?.end();
  globals.__pool = undefined;
  handle = undefined;
}

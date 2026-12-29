import { sql, type SQL } from 'drizzle-orm';
import { pgPolicy, pgRole } from 'drizzle-orm/pg-core';

/** Group role that every policy is written for. The login role in DATABASE_URL is a member of it. */
export const appUser = pgRole('app_user').existing();

// Each call is wrapped in a sub-select so Postgres evaluates it once per statement, not once per row.
export const orgMatches = sql`org_id = (select app.org_id())`;
export const isMember = sql`(select app.is_member())`;
export const isSystem = sql`(select app.is_system())`;
export const isSelf = sql`user_id = (select app.user_id())`;
export const can = (permission: string): SQL =>
  sql.raw(`(select app.can('${permission.replaceAll("'", "''")}'))`);

const all = (...parts: SQL[]) => sql.join(parts, sql` and `);

/**
 * The standard policies of a tenant table: rows of the current organisation only, and each operation
 * needs its permission. Leave an operation out and the database refuses it.
 */
export function tenantPolicies(
  table: string,
  allow: { read: SQL; insert?: SQL; update?: SQL; delete?: SQL }
) {
  return [
    pgPolicy(`${table}_read`, { for: 'select', to: appUser, using: all(orgMatches, allow.read) }),
    ...(allow.insert
      ? [pgPolicy(`${table}_insert`, { for: 'insert', to: appUser, withCheck: all(orgMatches, allow.insert) })]
      : []),
    ...(allow.update
      ? [
          pgPolicy(`${table}_update`, {
            for: 'update',
            to: appUser,
            using: all(orgMatches, allow.update),
            withCheck: all(orgMatches, allow.update)
          })
        ]
      : []),
    ...(allow.delete
      ? [pgPolicy(`${table}_delete`, { for: 'delete', to: appUser, using: all(orgMatches, allow.delete) })]
      : [])
  ];
}

/** For tables that hold no tenant data and are reached only through the auth library. */
export const appOnlyPolicy = (table: string) =>
  pgPolicy(`${table}_app`, { for: 'all', to: appUser, using: sql`true`, withCheck: sql`true` });

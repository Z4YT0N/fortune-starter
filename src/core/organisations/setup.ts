import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { appConfig } from '@/config/app';
import { defaultLocale } from '@/i18n/locale';
import { moduleServers } from '@/modules/server';
import type { Tx } from '../db/client';
import { createDefaultTaxRates } from '../documents/tax-rates';
import { defaultRoles } from '../permissions/default-roles';
import { organisations, rolePermissions, roles } from './schema';

/**
 * Creates an organisation owned by the current user of the transaction, ready for work: roles, tax rates
 * and whatever else the installed modules need.
 */
export async function createOrganisation(tx: Tx, input: { name: string; nameEn?: string | null }) {
  const { rows } = await tx.execute<{ id: string }>(sql`select app.create_organisation(${input.name}, ${input.nameEn ?? null}) as id`);
  const orgId = rows[0].id;
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
  await tx
    .update(organisations)
    .set({
      baseCurrency: appConfig.defaults.currency,
      timezone: appConfig.defaults.timezone,
      country: appConfig.defaults.country,
      defaultLocale
    })
    .where(eq(organisations.id, orgId));

  for (const { permissions, ...role } of defaultRoles) {
    const [{ id }] = await tx
      .insert(roles)
      .values({ orgId, ...role })
      .returning({ id: roles.id });
    // A project without the ready modules has roles that start empty.
    if (permissions.length) await tx.insert(rolePermissions).values(permissions.map((permission) => ({ orgId, roleId: id, permission })));
  }
  await createDefaultTaxRates(tx, orgId);
  for (const { setup } of moduleServers) await setup?.(tx, orgId);
  return orgId;
}

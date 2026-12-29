import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Tx } from '../db/client';
import { changesBetween, type AuditEntry } from '../audit/audit';
import { log } from '../log';
import { settings } from './schema';

/**
 * Settings of one area. The schema gives every field a default, so an organisation that has never opened
 * the settings page has complete settings. Declare a field only if the code reads it.
 */
export type SettingsArea<T extends z.ZodType> = { key: string; schema: T };
export const defineSettings = <T extends z.ZodType>(key: string, schema: T): SettingsArea<T> => ({ key, schema });

export async function readSettings<T extends z.ZodType>(tx: Tx, orgId: string, area: SettingsArea<T>): Promise<z.output<T>> {
  const [row] = await tx
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.orgId, orgId), eq(settings.key, area.key)));
  const parsed = area.schema.safeParse(row?.value ?? {});
  // A stored value from an older version may miss the current rules. Defaults are better than a crash.
  if (parsed.success) return parsed.data;
  log.warn({ orgId, area: area.key, issues: parsed.error.issues }, 'stored settings are not valid, using defaults');
  return area.schema.parse({});
}

/** Writes the settings and logs what changed. For actions; `writeSettings` alone is for setup and demo data. */
export async function changeSettings<T extends z.ZodType<Record<string, unknown>>>(
  tx: Tx,
  orgId: string,
  area: SettingsArea<T>,
  value: z.output<T>,
  audit: (entry: AuditEntry) => Promise<void>
) {
  // One change at a time, also while the row does not exist yet: the log has to show what each one replaced.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`settings:${orgId}:${area.key}`}, 0))`);
  const before = await readSettings(tx, orgId, area);
  await writeSettings(tx, orgId, area, value);
  await audit({ action: 'settings.updated', entity: { type: 'settings', label: area.key }, changes: changesBetween(before, value) });
}

export async function writeSettings<T extends z.ZodType>(tx: Tx, orgId: string, area: SettingsArea<T>, value: z.output<T>) {
  await tx
    .insert(settings)
    .values({ orgId, key: area.key, value })
    .onConflictDoUpdate({ target: [settings.orgId, settings.key], set: { value, updatedAt: new Date() } });
}

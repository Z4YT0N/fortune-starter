import 'server-only';
import { moduleServers } from '@/modules/server';
import type { Tx } from '../db/client';
import { documentCounters } from '../settings/schema';

export type Numbering = { kind: string; prefix: string; withYear: boolean; padding: number; lastNumber: number };

/** How each kind of document is numbered: what is stored, or the default until the first one exists. */
export async function listNumbering(tx: Tx): Promise<Numbering[]> {
  const stored = new Map((await tx.select().from(documentCounters)).map((row) => [row.kind, row]));
  return moduleServers
    .flatMap((module) => module.numbering ?? [])
    .map(({ kind, prefix }) => {
      const row = stored.get(kind);
      return row
        ? { kind, prefix: row.prefix, withYear: row.withYear, padding: row.padding, lastNumber: row.lastNumber }
        : { kind, prefix, withYear: true, padding: 5, lastNumber: 0 };
    });
}

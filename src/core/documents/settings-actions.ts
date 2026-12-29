'use server';

import { z as zod } from 'zod';
import { z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { AppError } from '../errors';
import { documentCounters } from '../settings/schema';
import { writeSettings } from '../settings/settings';
import { listNumbering } from './numbering';
import { documentSettings } from './settings';

const line = zod.string().trim().max(200, 'too_long');

export const saveDocumentSettings = defineAction(
  {
    permission: 'settings.manage',
    input: z.object({ language: z.enum(['ar', 'bilingual']), bankName: line, accountName: line, iban: line, footer: zod.string().trim().max(500, 'too_long') })
  },
  async ({ ctx, tx, input, audit }) => {
    await writeSettings(tx, ctx.org.id, documentSettings, input);
    await audit({ action: 'settings.updated', entity: { type: 'settings', label: 'documents' } });
  }
);

/** Changes how numbers look. The sequence itself belongs to the database. */
export const saveNumbering = defineAction(
  {
    permission: 'settings.manage',
    input: z.object({
      kind: z.string().max(30),
      prefix: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9-]{0,10}$/, 'prefix'),
      withYear: z.boolean(),
      padding: z.number().int().min(1).max(10)
    })
  },
  async ({ ctx, tx, input, audit }) => {
    const all = await listNumbering(tx);
    const current = all.find((item) => item.kind === input.kind);
    if (!current) throw new AppError('not_found');
    // Two kinds with one prefix would sooner or later print the same number.
    if (all.some((item) => item.kind !== input.kind && item.prefix.toLowerCase() === input.prefix.toLowerCase())) {
      throw new AppError('invalid_input', {}, { prefix: 'duplicate' });
    }
    const { kind, ...format } = input;
    await tx
      .insert(documentCounters)
      .values({ orgId: ctx.org.id, kind, ...format })
      .onConflictDoUpdate({ target: [documentCounters.orgId, documentCounters.kind], set: format });
    await audit({
      action: 'settings.numbering_changed',
      entity: { type: 'settings', label: kind },
      changes: { prefix: { from: current.prefix, to: input.prefix } }
    });
  }
);

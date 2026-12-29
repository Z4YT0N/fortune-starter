'use server';

import { eq } from 'drizzle-orm';
import { moduleServers } from '@/modules/server';
import { id, text, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import type { Tx } from '../db/client';
import { AppError } from '../errors';
import { organisations } from '../organisations/schema';
import { confirmFile, removeFile, reserveFile } from './files';
import { IMAGE_TYPES } from './kinds';

/** Read on use: this file and the modules import each other. */
const recordExists = async (tx: Tx, scope: string, entityId: string) => {
  const check = moduleServers.map((module) => module.fileScopes?.[scope]).find(Boolean);
  return check ? check(tx, entityId) : false;
};

export const startUpload = defineAction(
  {
    // The database checks `<scope>.write` for the scope named here.
    permission: null,
    input: z.object({ scope: z.string(), entityId: id(), name: text(200), mimeType: z.string(), size: z.number().int() })
  },
  async ({ ctx, tx, input }) => {
    if (input.scope === 'organisation') {
      if (!ctx.can('settings.manage')) throw new AppError('forbidden');
      if (input.entityId !== ctx.org.id) throw new AppError('not_found');
      if (!IMAGE_TYPES.includes(input.mimeType)) throw new AppError('file_type');
    } else {
      if (!ctx.can(`${input.scope}.write`)) throw new AppError('forbidden');
      if (!(await recordExists(tx, input.scope, input.entityId))) throw new AppError('not_found');
    }
    return reserveFile(tx, { orgId: ctx.org.id, userId: ctx.user.id }, input);
  }
);

export const finishUpload = defineAction({ permission: null, input: z.object({ id: id() }) }, async ({ ctx, tx, input, audit }) => {
  const file = await confirmFile(tx, input.id);
  if (file.scope === 'organisation') {
    const previous = ctx.org.logoFileId;
    await tx.update(organisations).set({ logoFileId: file.id }).where(eq(organisations.id, ctx.org.id));
    if (previous) await removeFile(tx, previous);
  }
  await audit({ action: 'file.added', entity: { type: file.scope, id: file.entityId, label: file.name } });
});

export const deleteFile = defineAction({ permission: null, input: z.object({ id: id() }) }, async ({ ctx, tx, input, audit }) => {
  if (ctx.org.logoFileId === input.id) await tx.update(organisations).set({ logoFileId: null }).where(eq(organisations.id, ctx.org.id));
  const file = await removeFile(tx, input.id);
  await audit({ action: 'file.deleted', entity: { type: file.scope, id: file.entityId, label: file.name } });
});

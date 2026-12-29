'use server';

import { and, eq } from 'drizzle-orm';
import { id, text, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { savedViews } from './schema';

export const saveView = defineAction(
  { permission: null, input: z.object({ list: z.string().max(50), name: text(60), query: z.string().max(1000) }) },
  async ({ ctx, tx, input }) => {
    await tx
      .insert(savedViews)
      .values({ ...input, orgId: ctx.org.id, userId: ctx.user.id })
      .onConflictDoUpdate({ target: [savedViews.orgId, savedViews.userId, savedViews.list, savedViews.name], set: { query: input.query } });
  }
);

export const deleteView = defineAction({ permission: null, input: z.object({ id: id() }) }, async ({ ctx, tx, input }) => {
  await tx.delete(savedViews).where(and(eq(savedViews.id, input.id), eq(savedViews.userId, ctx.user.id)));
});

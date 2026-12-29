'use server';

import { and, eq, ne } from 'drizzle-orm';
import { id, text, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { AppError } from '../errors';
import { sessions, users } from './schema';

export const saveProfile = defineAction({ permission: null, input: z.object({ name: text(100) }) }, async ({ ctx, tx, input, audit }) => {
  if (input.name === ctx.user.name) return;
  await tx.update(users).set({ name: input.name }).where(eq(users.id, ctx.user.id));
  await audit({
    action: 'account.renamed',
    entity: { type: 'account', id: ctx.user.id, label: input.name },
    changes: { name: { from: ctx.user.name, to: input.name } }
  });
});

/** By id, never by token: the token of another device has no business in this browser. */
export const revokeSession = defineAction({ permission: null, input: z.object({ id: id() }) }, async ({ ctx, tx, input }) => {
  const [gone] = await tx
    .delete(sessions)
    .where(and(eq(sessions.id, input.id), eq(sessions.userId, ctx.user.id)))
    .returning({ id: sessions.id });
  if (!gone) throw new AppError('not_found');
});

export const revokeOtherSessions = defineAction({ permission: null, input: z.object({}) }, async ({ ctx, tx }) => {
  await tx.delete(sessions).where(and(eq(sessions.userId, ctx.user.id), ne(sessions.id, ctx.sessionId)));
});

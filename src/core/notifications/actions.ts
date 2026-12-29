'use server';

import { and, inArray, isNull, eq } from 'drizzle-orm';
import { ids, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { notifications } from './schema';

/** Without ids: all of them. Row-level security limits it to the person's own. */
export const markNotificationsRead = defineAction({ permission: null, input: z.object({ ids: ids().optional() }) }, async ({ ctx, tx, input }) => {
  await tx
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, ctx.user.id), isNull(notifications.readAt), input.ids ? inArray(notifications.id, input.ids) : undefined));
});

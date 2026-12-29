import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { notifications } from '@/core/notifications/schema';

export const GET = defineRoute({ permission: null }, async ({ ctx }) => {
  const mine = eq(notifications.userId, ctx.user.id);
  const feed = await withOrg(ctx, async (tx) => ({
    unread: (
      await tx
        .select({ n: count() })
        .from(notifications)
        .where(and(mine, isNull(notifications.readAt)))
    )[0].n,
    items: await tx
      .select({
        id: notifications.id,
        type: notifications.type,
        params: notifications.params,
        href: notifications.href,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt
      })
      .from(notifications)
      .where(mine)
      .orderBy(desc(notifications.createdAt))
      .limit(20)
  }));
  return Response.json(feed);
});

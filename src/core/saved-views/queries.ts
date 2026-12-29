import 'server-only';
import { and, asc, eq } from 'drizzle-orm';
import { withOrg, type Context } from '../context/context';
import { savedViews } from './schema';

export const listViews = (ctx: Context, list: string) =>
  withOrg(ctx, (tx) =>
    tx
      .select({ id: savedViews.id, name: savedViews.name, query: savedViews.query })
      .from(savedViews)
      .where(and(eq(savedViews.list, list), eq(savedViews.userId, ctx.user.id)))
      .orderBy(asc(savedViews.name))
  );

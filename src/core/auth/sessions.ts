import 'server-only';
import { and, desc, eq, gt } from 'drizzle-orm';
import type { Context } from '../context/context';
import { withOrg } from '../context/context';
import { sessions } from './schema';
import { deviceName, knownAddress } from './user-agent';

/** The devices a person is signed in on, without their tokens. */
export const listSessions = async (ctx: Context) => {
  const rows = await withOrg(ctx, (tx) =>
    tx
      .select({ id: sessions.id, ipAddress: sessions.ipAddress, userAgent: sessions.userAgent, updatedAt: sessions.updatedAt })
      .from(sessions)
      .where(and(eq(sessions.userId, ctx.user.id), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.updatedAt))
  );
  return rows.map(({ userAgent, ipAddress, ...row }) => ({
    ...row,
    ipAddress: knownAddress(ipAddress),
    device: deviceName(userAgent),
    current: row.id === ctx.sessionId
  }));
};

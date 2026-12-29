import 'server-only';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { twoFactor } from 'better-auth/plugins';
import { and, eq, like, sql } from 'drizzle-orm';
import { after } from 'next/server';
import { appConfig, type Locale } from '@/config/app';
import { env } from '@/config/env';
import { defaultLocale, isLocale } from '@/i18n/locale';
import { normalizeEmail } from '@/lib/text';
import { audit } from '../audit/audit';
import { ipFrom, networkOf } from '../client-ip';
import { rawDb, withContext } from '../db/client';
import { log } from '../log';
import { members } from '../organisations/schema';
import { limitRate } from '../rate-limit';
import { sendAuthEmail } from './emails';
import { knownAddress } from './user-agent';
import * as tables from './schema';

/**
 * Identity only: who somebody is, their password, second factor and sessions. Organisations, roles and
 * invitations are ours (`src/core/organisations`), so there is one place that decides what they may do.
 */
function createAuth() {
  return betterAuth({
    appName: appConfig.nameEn,
    baseURL: env().APP_URL,
    secret: env().AUTH_SECRET,
    trustedOrigins: [env().APP_URL],
    telemetry: { enabled: false },
    database: drizzleAdapter(rawDb(), {
      provider: 'pg',
      schema: {
        user: tables.users,
        session: tables.sessions,
        account: tables.accounts,
        verification: tables.verifications,
        twoFactor: tables.twoFactors,
        rateLimit: tables.rateLimits
      }
    }),
    advanced: {
      database: { generateId: 'uuid' },
      cookiePrefix: 'app',
      ipAddress: { ipAddressHeaders: [env().CLIENT_IP_HEADER], trustedProxies: env().TRUSTED_PROXIES }
    },
    user: { additionalFields: { locale: { type: 'string', required: false, input: false } } },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      // No cookie cache: revoking a session or disabling a person takes effect on their next request.
      cookieCache: { enabled: false },
      additionalFields: { activeOrgId: { type: 'string', required: false, input: false } }
    },
    emailAndPassword: {
      enabled: true,
      // People join by invitation. See `acceptInvitation`.
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        // Sent after the response, so that the time it takes does not reveal whether the address exists.
        later(() => sendAuthEmail('reset', user, { url: `${env().APP_URL}/reset-password?token=${token}`, locale: localeOf(user) }));
      },
      onPasswordReset: async ({ user }) => {
        await forgetResetLinks(user.id);
        later(() => sendAuthEmail('passwordChanged', user, { locale: localeOf(user) }));
        await auditForUser(user, 'account.password_reset');
      }
    },
    emailVerification: {
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) => {
        later(() => sendAuthEmail('verify', user, { url: `${env().APP_URL}/verify-email?token=${token}`, locale: localeOf(user) }));
      }
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 120,
      customRules: {
        // For each network address. An office shares one, so the tighter limits are in the hook below.
        '/sign-in/email': { window: 60, max: 20 },
        '/two-factor/verify-totp': { window: 60, max: 10 },
        '/two-factor/verify-backup-code': { window: 60, max: 5 },
        '/request-password-reset': { window: 300, max: 10 },
        '/reset-password': { window: 300, max: 10 },
        '/send-verification-email': { window: 300, max: 10 },
        '/change-password': { window: 60, max: 5 }
      }
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // The library can skip the second step on a trusted device for 30 days. This app does not offer that, so a
        // request made by hand must not switch it on either.
        if (ctx.path.startsWith('/two-factor/verify')) return { context: { ...ctx, body: { ...ctx.body, trustDevice: false } } };
        const address = typeof ctx.body?.email === 'string' ? normalizeEmail(ctx.body.email) : null;
        if (!address) return;
        // Tight for one caller, wide for everybody together: a stranger who knows an address must not be able to keep
        // its owner out, and somebody with many addresses must not be able to go on guessing.
        const limits: Record<string, { caller: number; everybody: number }> = {
          '/sign-in/email': { caller: 10, everybody: 100 },
          '/request-password-reset': { caller: 3, everybody: 20 },
          '/send-verification-email': { caller: 3, everybody: 20 }
        };
        const limit = limits[ctx.path];
        if (limit) {
          const key = `${ctx.path}:${address}`;
          await limitRate(`${key}:${networkOf(ipFrom(ctx.headers))}`, limit.caller, 900)
            .then(() => limitRate(key, limit.everybody, 900))
            .catch(() => {
              throw new APIError('TOO_MANY_REQUESTS', { code: 'RATE_LIMITED' });
            });
        }
        return { context: { ...ctx, body: { ...ctx.body, email: address } } };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.context.returned instanceof APIError) return;
        const before = ctx.context.session?.user;
        const opened = ctx.context.newSession;
        const address = knownAddress(opened?.session.ipAddress);
        if (ctx.path === '/sign-in/email' && opened) {
          // With two-factor the right password opens nothing yet, and the log must not say that it did.
          const half = Boolean((opened.user as { twoFactorEnabled?: boolean }).twoFactorEnabled);
          await auditForUser(opened.user, half ? 'account.code_requested' : 'account.signed_in', address);
        } else if (ctx.path.startsWith('/two-factor/verify') && !before && opened) {
          await auditForUser(opened.user, 'account.signed_in', address);
        }
        if (!before) return;
        // Confirming a code while already signed in is the last step of switching the second factor on.
        const turnedOn = ctx.path === '/two-factor/verify-totp' && !before.twoFactorEnabled;
        const action = turnedOn ? 'account.two_factor_enabled' : ACCOUNT_EVENTS[ctx.path];
        if (action) await auditForUser(before, action);
        if (ctx.path === '/change-password') await forgetResetLinks(before.id);
        if (ctx.path === '/change-password') later(() => sendAuthEmail('passwordChanged', before, { locale: localeOf(before) }));
      })
    },
    databaseHooks: {
      session: {
        create: {
          // The last step of every way of signing in, second factor included.
          before: async (session) => {
            const { rows } = await rawDb().execute<{ ok: boolean }>(sql`select app.may_sign_in(${session.userId}) as ok`);
            if (!rows[0].ok) throw new APIError('FORBIDDEN', { code: 'ACCOUNT_DISABLED' });
          }
        }
      }
    },
    plugins: [twoFactor({ issuer: appConfig.nameEn }), nextCookies()]
  });
}

const ACCOUNT_EVENTS: Record<string, string> = {
  '/change-password': 'account.password_changed',
  '/two-factor/disable': 'account.two_factor_disabled'
};

let instance: ReturnType<typeof createAuth> | undefined;
/** Created on first use: `next build` must work without secrets. */
export const auth = () => (instance ??= createAuth());

const localeOf = (user: object): Locale => {
  const locale = (user as { locale?: unknown }).locale;
  return isLocale(locale) ? locale : defaultLocale;
};

function later(work: () => Promise<void>) {
  const run = () => work().catch((err) => log.error({ err }, 'account e-mail failed'));
  try {
    after(run);
  } catch {
    // Outside a request, for example in tests or the command line.
    void run();
  }
}

/** A new password makes every link that was sent before it useless. */
const forgetResetLinks = (userId: string) =>
  rawDb()
    .delete(tables.verifications)
    .where(and(eq(tables.verifications.value, userId), like(tables.verifications.identifier, 'reset-password:%')));

const activeMemberships = (userId: string) =>
  withContext({ userId }, (tx) =>
    tx
      .select({ orgId: members.orgId })
      .from(members)
      .where(and(eq(members.userId, userId), eq(members.status, 'active')))
  );

/** Account events have no organisation of their own: they are written to the log of each one. */
export async function auditForUser(user: { id: string; name: string; email: string }, action: string, ipAddress?: string | null) {
  for (const { orgId } of await activeMemberships(user.id)) {
    const actor = { orgId, userId: user.id, userName: user.name, userEmail: user.email, ipAddress };
    await withContext(actor, (tx) => audit(tx, actor, { action, entity: { type: 'account', id: user.id, label: user.name } }));
  }
}

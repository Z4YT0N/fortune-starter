import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { after } from 'next/server';
import type { z } from 'zod';
import { fieldErrors } from '@/lib/validation';
import { audit, type AuditEntry } from '../audit/audit';
import type { Tx } from '../db/client';
import { AppError, toAppError } from '../errors';
import { log } from '../log';
import { limitRate } from '../rate-limit';
import { actorOf, getContext, withOrg, type Context } from './context';

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; params?: Record<string, string | number>; fields?: Record<string, string> };

type Handler<Input, T> = (args: {
  ctx: Context;
  /** One transaction with the person's identity. Everything the action writes goes through it. */
  tx: Tx;
  input: Input;
  /** Adds an entry to the audit log in the same transaction. */
  audit: (entry: AuditEntry) => Promise<void>;
  /** Runs once the transaction has been saved and the answer sent, for example to send an e-mail. */
  afterCommit: (work: () => Promise<void>) => void;
}) => Promise<T>;

type Options<Schema> = {
  permission: string | null;
  input: Schema;
  /** At most `max` calls in `seconds`, for each organisation. For actions that send something or cost money. */
  limit?: { name: string; max: number; seconds: number };
};

/** Sign-in, permission, validation, limit: in that order, before any work. */
async function admit<Schema extends z.ZodType>(options: Options<Schema>, raw: unknown) {
  const ctx = await getContext();
  if (!ctx) throw new AppError('signed_out');
  if (options.permission && !ctx.can(options.permission)) throw new AppError('forbidden');
  const parsed = options.input.safeParse(raw);
  if (!parsed.success) throw new AppError('invalid_input', {}, fieldErrors(parsed.error));
  if (options.limit) await limitRate(`${options.limit.name}:${ctx.org.id}`, options.limit.max, options.limit.seconds);
  return { ctx, input: parsed.data };
}

/**
 * Every server action is made with this: sign-in, permission, validation, one transaction, translated
 * errors. `permission: null` means any member.
 *
 *   export const renameCustomer = defineAction(
 *     { permission: 'customers.write', input: z.object({ id: id(), name: text() }) },
 *     async ({ tx, input, audit }) => { ... }
 *   );
 */
export function defineAction<Schema extends z.ZodType, T>(options: Options<Schema>, handler: Handler<z.output<Schema>, T>) {
  return async function action(raw: z.input<Schema>): Promise<ActionResult<T>> {
    try {
      const { ctx, input } = await admit(options, raw);
      const later: (() => Promise<void>)[] = [];
      const data = await withOrg(ctx, (tx) =>
        handler({
          ctx,
          tx,
          input,
          audit: (entry) => audit(tx, actorOf(ctx), entry),
          afterCommit: (work) => later.push(work)
        })
      );
      for (const work of later) after(() => work().catch((err) => log.error({ err }, 'work after an action failed')));
      // Lists, counters and the overview may all depend on what just changed.
      revalidatePath('/', 'layout');
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      return failure(error);
    }
  };
}

/**
 * An action that waits for another company's server, such as a payment gateway. It opens its own short
 * transactions with `withOrg` before and after the wait: a transaction that stays open meanwhile would hold a
 * database connection and its locks for as long as the other side likes.
 */
export function defineLongAction<Schema extends z.ZodType, T>(
  options: Options<Schema> & { limit: NonNullable<Options<Schema>['limit']> },
  handler: (args: { ctx: Context; input: z.output<Schema> }) => Promise<T>
) {
  return async function action(raw: z.input<Schema>): Promise<ActionResult<T>> {
    try {
      const data = await handler(await admit(options, raw));
      revalidatePath('/', 'layout');
      return { ok: true, data };
    } catch (error) {
      unstable_rethrow(error);
      return failure(error);
    }
  };
}

/**
 * A server action that works without sign-in. `because` says why that is safe. Limit its rate: anybody can
 * call it.
 */
export function definePublicAction<Schema extends z.ZodType, T>(options: { because: string; input: Schema }, handler: (input: z.output<Schema>) => Promise<T>) {
  return async function action(raw: z.input<Schema>): Promise<ActionResult<T>> {
    try {
      const parsed = options.input.safeParse(raw);
      if (!parsed.success) throw new AppError('invalid_input', {}, fieldErrors(parsed.error));
      return { ok: true, data: await handler(parsed.data) };
    } catch (error) {
      unstable_rethrow(error);
      return failure(error);
    }
  };
}

export function failure(error: unknown): Extract<ActionResult<never>, { ok: false }> {
  const known = toAppError(error);
  if (known) return { ok: false, error: known.code, params: known.params, fields: known.fields };
  log.error({ err: error }, 'action failed');
  return { ok: false, error: 'unexpected' };
}

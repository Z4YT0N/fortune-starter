'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useTransition } from 'react';
import { toast } from 'sonner';
import type { ActionResult } from '@/core/context/define-action';

type Failure = Extract<ActionResult<unknown>, { ok: false }>;

/** Turns a failed action into words. */
export function useErrorText() {
  const t = useTranslations('errors');
  const fields = useTranslations('partyFields');
  const comma = useTranslations('common')('comma');
  return useCallback(
    (failure: Pick<Failure, 'error' | 'params'>) => {
      const key = failure.error as Parameters<typeof t>[0];
      if (!t.has(key)) return t('unexpected');
      const params: Record<string, string | number> = { ...failure.params };
      // "What is missing" arrives as field names and is shown as labels.
      if (typeof params.fields === 'string') {
        params.fields = params.fields
          .split(',')
          .map((field) => fields(field as Parameters<typeof fields>[0]))
          .join(comma);
      }
      return t(key, params as never);
    },
    [t, fields, comma]
  );
}

/**
 * Calls a server action from a button. Errors appear as a message; success can show one too.
 *
 *   const { run, pending } = useAction(archiveCustomer, { done: t('archived') });
 *   <Button disabled={pending} onClick={() => run({ ids })} />
 */
export function useAction<Input, T>(action: (input: Input) => Promise<ActionResult<T>>, options: { done?: string; onSuccess?: (data: T) => void } = {}) {
  const [pending, start] = useTransition();
  const errorText = useErrorText();
  const run = (input: Input) =>
    start(async () => {
      const result = await action(input);
      // The action may have redirected; then there is nothing to report.
      if (!result) return;
      if (!result.ok) {
        toast.error(errorText(result), { duration: 8000 });
        return;
      }
      if (options.done) toast.success(options.done);
      options.onSuccess?.(result.data);
    });
  return { run, pending };
}

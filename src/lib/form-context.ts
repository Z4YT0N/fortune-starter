'use client';

import { createFormHookContexts } from '@tanstack/react-form';
import { useTranslations } from 'next-intl';

export const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts();

/** Props every field component shares. */
export type BaseFieldProps = {
  label: string;
  description?: string;
  /** Marks the label. The rule itself lives in the schema. */
  required?: boolean;
};

/** The message for the current field, once it was touched or the form was submitted. */
export function useFieldError(): string | null {
  const text = useErrorOf();
  return text(useFieldContext().state.meta);
}

/** The same for fields that are not one of the shared components, such as the lines of an invoice. */
export function useErrorOf() {
  const t = useTranslations('validation');
  return (meta: { isTouched: boolean; isValid: boolean; errors: unknown[] }) => {
    if (!meta.isTouched || meta.isValid) return null;
    const error = meta.errors[0] as { message?: string } | string | undefined;
    const key = (typeof error === 'string' ? error : error?.message) as Parameters<typeof t>[0];
    return key && t.has(key) ? t(key) : t('invalid');
  };
}

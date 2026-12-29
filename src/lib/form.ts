'use client';

import { createFormHook, type StandardSchemaV1 } from '@tanstack/react-form';
import { useRef } from 'react';
import { toast } from 'sonner';
import {
  DayField,
  NumberField,
  PasswordField,
  SelectField,
  SubmitButton,
  SwitchField,
  TextareaField,
  TextField
} from '@/components/forms/fields';
import type { ActionResult } from '@/core/context/define-action';
import { useErrorText } from '@/hooks/use-action';
import { fieldContext, formContext } from './form-context';

export const { useAppForm, withForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField, NumberField, PasswordField, TextareaField, SelectField, SwitchField, DayField },
  formComponents: { SubmitButton }
});

/**
 * A form that checks the shared schema in the browser, sends the values to a server action, and shows the
 * server's own field errors in the same places.
 *
 *   const form = useActionForm({ schema: customerInput, defaultValues, action: createCustomer, onSuccess });
 *   <form {...submitProps(form)}><form.AppField name='name'>{(field) => <field.TextField label='…' />}</form.AppField></form>
 */
export function useActionForm<Values, T>(options: {
  schema: StandardSchemaV1<Values, unknown>;
  defaultValues: Values;
  action: (values: Values) => Promise<ActionResult<T>>;
  onSuccess?: (data: T) => void;
}) {
  const errorText = useErrorText();
  const result = useRef<{ data: T } | null>(null);
  return useAppForm({
    defaultValues: options.defaultValues,
    validators: {
      onSubmit: options.schema,
      onSubmitAsync: async ({ value }) => {
        const response = await options.action(value);
        if (!response) return undefined; // redirected
        if (response.ok) {
          result.current = { data: response.data };
          return undefined;
        }
        const fields = response.fields ?? {};
        if (response.error !== 'invalid_input' || !Object.keys(fields).length) toast.error(errorText(response), { duration: 8000 });
        return { form: response.error, fields: Object.fromEntries(Object.entries(fields).map(([name, message]) => [name, { message }])) } as never;
      }
    },
    onSubmit: () => {
      if (result.current) options.onSuccess?.(result.current.data);
      result.current = null;
    }
  });
}

export const submitProps = (form: { handleSubmit: () => unknown }) => ({
  noValidate: true,
  onSubmit: (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }
});

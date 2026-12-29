'use client';

import { ar } from 'react-day-picker/locale';
import { IconCalendar, IconEye, IconEyeOff } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatDay } from '@/lib/dates';
import { useFieldContext, useFieldError, useFormContext, type BaseFieldProps } from '@/lib/form-context';
import { cn } from '@/lib/utils';

/** Label, control, hint and error, wired together for screen readers. */
function Shell({
  label,
  description,
  required,
  children
}: BaseFieldProps & { children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const error = useFieldError();
  const note = error ? `${id}-error` : description ? `${id}-hint` : undefined;
  return (
    <Field data-invalid={Boolean(error)} className='gap-1'>
      <FieldLabel htmlFor={id}>
        {label}
        {required && <span className='text-destructive'>*</span>}
      </FieldLabel>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': note })}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : description && <FieldDescription id={`${id}-hint`}>{description}</FieldDescription>}
    </Field>
  );
}

type TextProps = BaseFieldProps & Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'id'>;

/** One line of text. Use `ltr` for e-mails, phones, codes and numbers. */
export function TextField({ label, description, required, ltr, className, ...props }: TextProps & { ltr?: boolean }) {
  const field = useFieldContext<string | null | undefined>();
  return (
    <Shell label={label} description={description} required={required}>
      {(control) => (
        <Input
          {...control}
          {...props}
          name={field.name}
          value={field.state.value ?? ''}
          onBlur={field.handleBlur}
          onChange={(event) => field.handleChange(event.target.value)}
          // An empty field with `auto` would put its placeholder on the left, also in Arabic.
          dir={ltr ? 'ltr' : field.state.value ? 'auto' : undefined}
          // An empty Latin field still starts where the reader's eye is.
          className={cn(ltr && 'rtl:text-right', className)}
        />
      )}
    </Shell>
  );
}

/** A typed amount or quantity. Kept as text: the browser never turns money into a floating point number. */
export const NumberField = (props: TextProps) => <TextField ltr inputMode='decimal' autoComplete='off' {...props} />;

export function PasswordField(props: TextProps) {
  const t = useTranslations('common');
  const [visible, setVisible] = useState(false);
  return (
    <div className='relative'>
      <TextField ltr type={visible ? 'text' : 'password'} className='pe-9' {...props} />
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        className='absolute end-0.5 top-6.5'
        onClick={() => setVisible(!visible)}
        aria-label={t(visible ? 'hidePassword' : 'showPassword')}
      >
        {visible ? <IconEyeOff /> : <IconEye />}
      </Button>
    </div>
  );
}

export function TextareaField({
  label,
  description,
  required,
  ...props
}: BaseFieldProps & Omit<ComponentProps<typeof Textarea>, 'value' | 'onChange' | 'onBlur' | 'id'>) {
  const field = useFieldContext<string | null | undefined>();
  return (
    <Shell label={label} description={description} required={required}>
      {(control) => (
        <Textarea
          {...control}
          dir={field.state.value ? 'auto' : undefined}
          {...props}
          name={field.name}
          value={field.state.value ?? ''}
          onBlur={field.handleBlur}
          onChange={(event) => field.handleChange(event.target.value)}
        />
      )}
    </Shell>
  );
}

export type Option = { value: string; label: string };

export function SelectField({
  label,
  description,
  required,
  options,
  placeholder,
  disabled,
  onChange
}: BaseFieldProps & { options: Option[]; placeholder?: string; disabled?: boolean; onChange?: (value: string) => void }) {
  const t = useTranslations('common');
  const field = useFieldContext<string | null | undefined>();
  return (
    <Shell label={label} description={description} required={required}>
      {(control) => (
        <Select
          items={options}
          name={field.name}
          value={field.state.value || null}
          disabled={disabled}
          onValueChange={(value) => {
            field.handleChange(value ?? '');
            onChange?.(value ?? '');
          }}
        >
          <SelectTrigger {...control} className='w-full'>
            <SelectValue placeholder={placeholder ?? t('choose')} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Shell>
  );
}

export function SwitchField({ label, description }: BaseFieldProps) {
  const field = useFieldContext<boolean>();
  const id = useId();
  return (
    <div className='flex items-start gap-3'>
      <Switch id={id} checked={Boolean(field.state.value)} onCheckedChange={(value) => field.handleChange(value)} className='mt-1' />
      <label htmlFor={id}>
        <span className='block font-medium'>{label}</span>
        {description && <span className='block text-sm text-muted-foreground'>{description}</span>}
      </label>
    </div>
  );
}

const toDate = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};
const fromDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A calendar day, shown as 31/03/2026 and stored as 2026-03-31. */
export function DayPicker({
  value,
  onChange,
  clearable,
  placeholder,
  className,
  ...control
}: { value: string | null | undefined; onChange: (value: string | null) => void; clearable?: boolean; placeholder?: string } & Omit<
  ComponentProps<typeof Button>,
  'value' | 'onChange'
>) {
  const t = useTranslations('common');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            className={cn('w-full justify-between border-input bg-card font-normal dark:bg-input/30', !value && 'text-muted-foreground', className)}
            {...control}
          />
        }
      >
        {value ? <bdi dir='ltr'>{formatDay(value)}</bdi> : <span className='truncate'>{placeholder ?? t('chooseDay')}</span>}
        <IconCalendar className='opacity-60' />
      </PopoverTrigger>
      <PopoverContent className='w-auto' align='start'>
        <Calendar
          mode='single'
          locale={locale === 'ar' ? ar : undefined}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          numerals='latn'
          weekStartsOn={0}
          defaultMonth={value ? toDate(value) : undefined}
          selected={value ? toDate(value) : undefined}
          onSelect={(date) => {
            if (date) onChange(fromDate(date));
            setOpen(false);
          }}
        />
        {clearable && value && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
          >
            {t('clear')}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function DayField({ label, description, required, clearable, placeholder }: BaseFieldProps & { clearable?: boolean; placeholder?: string }) {
  const field = useFieldContext<string | null | undefined>();
  return (
    <Shell label={label} description={description} required={required}>
      {(control) => <DayPicker {...control} value={field.state.value} onChange={field.handleChange} clearable={clearable} placeholder={placeholder} />}
    </Shell>
  );
}

/** Keeps its width and refuses a second click while the form is on its way. */
export function SubmitButton({ children, ...props }: ComponentProps<typeof LoadingButton>) {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(submitting) => (
        <LoadingButton type='submit' {...props} loading={submitting} disabled={props.disabled || submitting}>
          {children}
        </LoadingButton>
      )}
    </form.Subscribe>
  );
}

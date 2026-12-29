'use client';

import { IconChevronDown, IconPlus, IconTrash } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Panel } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Money } from '@/components/values';
import type { DocumentInputValues, LineInputValues } from '@/core/documents/input';
import type { TaxRate } from '@/core/documents/tax-rates';
import { withForm } from '@/lib/form';
import { useErrorOf } from '@/lib/form-context';
import { calculateDocument, isDecimal, trimDecimal, type DocumentTotals, type TaxLeft } from '@/lib/money';
import { localName, normalizeNumber } from '@/lib/text';
import { cn } from '@/lib/utils';
import { ItemInput } from './item-input';

export type EditorValues = DocumentInputValues & { exchangeRate?: string };

export const blankLine = (taxRateId: string, unit: string): LineInputValues => ({
  productId: null,
  name: '',
  nameEn: '',
  description: '',
  quantity: '1',
  unit,
  unitPrice: '',
  discountPercent: '0',
  taxRateId
});

/** The same calculation as the server. Null while something typed is not a number yet. */
export function previewTotals(values: EditorValues, rates: Map<string, TaxRate>, baseCurrency: string, left?: TaxLeft[]): DocumentTotals | null {
  const number = (value: string | undefined, fallback = '0') => normalizeNumber(value ?? '') || fallback;
  try {
    return calculateDocument({
      currency: values.currency,
      baseCurrency,
      left,
      exchangeRate: values.currency === baseCurrency ? '1' : number(values.exchangeRate, '1'),
      discountType: values.discountType,
      discountValue: number(values.discountValue),
      lines: values.lines.map((line) => {
        const rate = rates.get(line.taxRateId);
        return {
          quantity: number(line.quantity),
          unitPrice: number(line.unitPrice),
          discountPercent: number(line.discountPercent),
          taxRate: rate?.rate ?? '0',
          taxCategory: rate?.category ?? 'S',
          taxReasonCode: rate?.reasonCode,
          taxReason: rate?.reason
        };
      })
    });
  } catch {
    return null;
  }
}

const GRID = 'md:grid md:grid-cols-[minmax(12rem,1fr)_5rem_5.5rem_7rem_4.5rem_8.5rem_7rem_4rem] md:items-start md:gap-1.5';

function LineError({ meta }: { meta: { isTouched: boolean; isValid: boolean; errors: unknown[] } }) {
  const message = useErrorOf()(meta);
  return message && <p className='mt-0.5 text-xs text-destructive'>{message}</p>;
}

type EditorProps = {
  taxRates: TaxRate[];
  baseCurrency: string;
  bilingual: boolean;
  units: string[];
  /** On a credit note: what is left of its invoice. */
  left?: TaxLeft[];
};

/** Lines and totals of a priced document. Shared by invoices, credit notes and quotations. */
export const LinesEditor = withForm({
  defaultValues: {} as EditorValues,
  props: { taxRates: [], baseCurrency: 'SAR', bilingual: false, units: [] } as EditorProps,
  render: function Render({ form, taxRates, baseCurrency, bilingual, units, left }) {
    const t = useTranslations('documents');
    const locale = useLocale();
    const rates = new Map(taxRates.map((rate) => [rate.id, rate]));
    const [open, setOpen] = useState<number | null>(null);
    const invalid = (meta: { isTouched: boolean; isValid: boolean }) => meta.isTouched && !meta.isValid;
    const options = taxRates.map((rate) => ({ value: rate.id, label: localName(rate, locale) }));

    return (
      <Panel title={t('lines')} flush>
        <div className={cn('hidden border-b px-4 py-2 text-sm text-muted-foreground', GRID)}>
          <span>{t('item')}</span>
          <span>{t('quantity')}</span>
          <span>{t('unit')}</span>
          <span>{t('unitPrice')}</span>
          <span>{t('discountPercent')}</span>
          <span>{t('tax')}</span>
          <span className='text-end'>{t('lineTotal')}</span>
        </div>
        <form.Field name='lines' mode='array'>
          {(lines) => (
            <>
              {lines.state.value.map((_, index) => (
                // Rows have no identity of their own before they are saved.
                // oxlint-disable-next-line react/no-array-index-key
                <div key={index} className='border-b px-4 py-2.5 md:py-1.5'>
                  <div className={cn('grid grid-cols-2 gap-2', GRID)}>
                    <form.Field name={`lines[${index}].name`}>
                      {(field) => (
                        <div className='col-span-2 md:col-span-1'>
                          <ItemInput
                            value={field.state.value}
                            invalid={invalid(field.state.meta)}
                            onBlur={field.handleBlur}
                            onChange={(value) => {
                              field.handleChange(value);
                              form.setFieldValue(`lines[${index}].productId`, null);
                            }}
                            onPick={(product) => {
                              const line = lines.state.value[index];
                              lines.replaceValue(index, {
                                ...line,
                                productId: product.id,
                                name: product.name,
                                nameEn: product.nameEn ?? '',
                                description: product.description ?? '',
                                unit: product.unit,
                                unitPrice: trimDecimal(product.unitPrice),
                                taxRateId: rates.has(product.taxRateId) ? product.taxRateId : line.taxRateId
                              });
                            }}
                          />
                          <LineError meta={field.state.meta} />
                        </div>
                      )}
                    </form.Field>
                    {(
                      [
                        ['quantity', 'quantity'],
                        ['unit', 'unit'],
                        ['unitPrice', 'unitPrice'],
                        ['discountPercent', 'discountPercent']
                      ] as const
                    ).map(([name, label]) => (
                      <form.Field key={name} name={`lines[${index}].${name}`}>
                        {(field) => (
                          <label>
                            <span className='text-xs text-muted-foreground md:sr-only'>{t(label)}</span>
                            <Input
                              value={field.state.value}
                              onChange={(event) => field.handleChange(event.target.value)}
                              onBlur={field.handleBlur}
                              onFocus={(event) => name !== 'unit' && event.target.select()}
                              aria-invalid={invalid(field.state.meta)}
                              dir={name === 'unit' ? 'auto' : 'ltr'}
                              inputMode={name === 'unit' ? 'text' : 'decimal'}
                              list={name === 'unit' ? 'line-units' : undefined}
                              autoComplete='off'
                              className={cn('px-2', name === 'unit' && 'rtl:text-right')}
                            />
                            <LineError meta={field.state.meta} />
                          </label>
                        )}
                      </form.Field>
                    ))}
                    <form.Field name={`lines[${index}].taxRateId`}>
                      {(field) => (
                        <div>
                          <span className='text-xs text-muted-foreground md:sr-only'>{t('tax')}</span>
                          <Select items={options} value={field.state.value} onValueChange={(value) => field.handleChange(value ?? '')}>
                            <SelectTrigger className='w-full' aria-label={t('tax')} aria-invalid={invalid(field.state.meta)}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className='w-auto min-w-56'>
                              {options.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </form.Field>
                    <form.Subscribe selector={(state) => previewTotals(state.values, rates, baseCurrency)?.lines[index]?.net}>
                      {(net) => (
                        <div className='flex items-end md:h-8 md:items-center md:justify-end'>
                          <span className='me-2 text-xs text-muted-foreground md:hidden'>{t('lineTotal')}</span>
                          {net !== undefined && (
                            <Money amount={net} currency={form.state.values.currency} locale={locale} hideCurrency className='font-medium' />
                          )}
                        </div>
                      )}
                    </form.Subscribe>
                    <div className='col-span-2 flex justify-end md:col-span-1'>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon'
                        onClick={() => setOpen(open === index ? null : index)}
                        aria-expanded={open === index}
                        aria-label={t('lineDetails')}
                        title={t('lineDetails')}
                      >
                        <IconChevronDown className={cn('transition-transform', open === index && 'rotate-180')} />
                      </Button>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon'
                        disabled={lines.state.value.length === 1}
                        onClick={() => lines.removeValue(index)}
                        aria-label={t('removeLine')}
                        title={t('removeLine')}
                      >
                        <IconTrash />
                      </Button>
                    </div>
                  </div>
                  {open === index && (
                    <div className='mt-2 grid gap-2 md:grid-cols-2'>
                      <form.Field name={`lines[${index}].description`}>
                        {(field) => (
                          <Textarea
                            value={field.state.value ?? ''}
                            onChange={(event) => field.handleChange(event.target.value)}
                            placeholder={t('description')}
                            aria-label={t('description')}
                            dir='auto'
                            rows={2}
                          />
                        )}
                      </form.Field>
                      {bilingual && (
                        <form.Field name={`lines[${index}].nameEn`}>
                          {(field) => (
                            <Input
                              value={field.state.value ?? ''}
                              onChange={(event) => field.handleChange(event.target.value)}
                              placeholder={t('itemEn')}
                              aria-label={t('itemEn')}
                              dir='ltr'
                            />
                          )}
                        </form.Field>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <div className='flex flex-wrap items-start justify-between gap-6 p-4'>
                <Button type='button' variant='outline' onClick={() => lines.pushValue(blankLine(taxRates[0]?.id ?? '', units[0] ?? ''))}>
                  <IconPlus />
                  {t('addLine')}
                </Button>
                <Totals form={form as never} taxRates={taxRates} baseCurrency={baseCurrency} left={left} />
              </div>
            </>
          )}
        </form.Field>
        <datalist id='line-units'>
          {units.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
      </Panel>
    );
  }
});

const Totals = withForm({
  defaultValues: {} as EditorValues,
  props: { taxRates: [], baseCurrency: 'SAR' } as Pick<EditorProps, 'taxRates' | 'baseCurrency' | 'left'>,
  render: function Render({ form, taxRates, baseCurrency, left }) {
    const t = useTranslations('documents');
    const locale = useLocale();
    const rates = new Map(taxRates.map((rate) => [rate.id, rate]));
    return (
      <form.Subscribe selector={(state) => state.values}>
        {(values) => {
          const totals = previewTotals(values, rates, baseCurrency, left);
          const row = (label: string, amount: number | undefined, className?: string) => (
            <div className={cn('flex items-baseline justify-between gap-6', className)}>
              <dt>{label}</dt>
              <dd>{amount === undefined ? '-' : <Money amount={amount} currency={values.currency} locale={locale} />}</dd>
            </div>
          );
          return (
            <dl className='w-full space-y-1.5 sm:w-80' aria-live='polite'>
              {row(t('subtotal'), totals?.subtotal)}
              <div className='flex items-center justify-between gap-3'>
                <dt>{t('documentDiscount')}</dt>
                <dd className='flex gap-1'>
                  <form.Field name='discountValue'>
                    {(field) => (
                      <Input
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.target.value)}
                        onFocus={(event) => event.target.select()}
                        aria-label={t('documentDiscount')}
                        aria-invalid={(field.state.meta.isTouched && !field.state.meta.isValid) || (!totals && isDecimal(normalizeNumber(field.state.value)))}
                        inputMode='decimal'
                        dir='ltr'
                        className='h-7 w-20 px-2'
                      />
                    )}
                  </form.Field>
                  <form.Field name='discountType'>
                    {(field) => (
                      <Select
                        items={(['percent', 'amount'] as const).map((value) => ({ value, label: t(`discountTypes.${value}`) }))}
                        value={field.state.value}
                        onValueChange={(value) => field.handleChange(value as 'percent')}
                      >
                        <SelectTrigger size='sm' aria-label={t('discount')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value='percent'>{t('discountTypes.percent')}</SelectItem>
                          <SelectItem value='amount'>{t('discountTypes.amount')}</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </form.Field>
                </dd>
              </div>
              {row(t('taxable'), totals?.taxableTotal)}
              {row(t('taxTotal'), totals?.taxTotal)}
              {row(t('total'), totals?.total, 'border-t pt-2 text-lg font-semibold')}
              {values.currency !== baseCurrency && totals && (
                <div className='flex justify-between text-sm text-muted-foreground'>
                  <dt>{t('taxTotalIn', { currency: baseCurrency })}</dt>
                  <dd>
                    <Money amount={totals.taxTotalBase} currency={baseCurrency} locale={locale} />
                  </dd>
                </div>
              )}
            </dl>
          );
        }}
      </form.Subscribe>
    );
  }
});

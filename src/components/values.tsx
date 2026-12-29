import { formatDateTime, formatDay } from '@/lib/dates';
import { currencyLabel, formatAmount } from '@/lib/money';
import { isolateNumbers } from '@/lib/text';
import { cn } from '@/lib/utils';

/**
 * Latin text inside Arabic: phone numbers, e-mails, codes, dates. Without it the browser reorders the
 * parts, and +966 50 123 4567 reads backwards.
 */
export const Ltr = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <bdi dir='ltr' className={className}>
    {children}
  </bdi>
);

/** Text typed by people, in either language. The browser finds its direction from the first letter. */
export const Name = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <bdi className={className}>{typeof children === 'string' ? isolateNumbers(children) : children}</bdi>
);

export function Money({
  amount,
  currency,
  locale,
  className,
  hideCurrency
}: {
  amount: number;
  currency: string;
  locale: string;
  className?: string;
  hideCurrency?: boolean;
}) {
  return (
    <span className={cn('whitespace-nowrap', className)}>
      <bdi dir='ltr'>{formatAmount(amount, currency)}</bdi>
      {!hideCurrency && <span className='ms-1 text-[0.8em] font-normal opacity-65'>{currencyLabel(currency, locale)}</span>}
    </span>
  );
}

export const Day = ({ value, className }: { value: string | null | undefined; className?: string }) =>
  value ? <Ltr className={className}>{formatDay(value)}</Ltr> : <span className='text-muted-foreground'>-</span>;

export const DateTime = ({ value, timeZone, className }: { value: Date | string; timeZone: string; className?: string }) => (
  <Ltr className={cn('whitespace-nowrap', className)}>{formatDateTime(value, timeZone)}</Ltr>
);

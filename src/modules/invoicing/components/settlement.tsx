import { useTranslations } from 'next-intl';
import { MoneyStrip, type StripPart } from '@/components/money-strip';
import { Money } from '@/components/values';

type Figures = { paid: number; credited: number; balance: number; late: boolean; currency: string };

/** What became of an invoice's total: the money strip for one document. */
export function Settlement({ paid, credited, balance, late, currency, locale }: Figures & { locale: string }) {
  const t = useTranslations('invoicing');
  const part = (key: string, color: StripPart['color'], label: string, amount: number): StripPart => ({
    key,
    color,
    label,
    amount: Math.max(0, amount),
    value: <Money amount={amount} currency={currency} locale={locale} />
  });
  return (
    <MoneyStrip
      parts={[
        part('paid', 'settled', t('paid'), paid),
        ...(credited ? [part('credited', 'credited', t('credited'), credited)] : []),
        balance < 0 ? part('owed', 'late1', t('owed'), -balance) : part('due', late ? 'late3' : 'waiting', t(late ? 'late' : 'due'), balance)
      ]}
    />
  );
}

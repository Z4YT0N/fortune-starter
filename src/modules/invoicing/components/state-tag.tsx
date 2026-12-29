import { useTranslations } from 'next-intl';
import { Status, type Tone } from '@/components/status';

const TONES: Record<string, Tone> = {
  draft: 'neutral',
  issued: 'info',
  unpaid: 'info',
  partial: 'warning',
  overdue: 'danger',
  paid: 'success',
  overpaid: 'warning',
  credited: 'neutral'
};

export function InvoiceStateTag({ state }: { state: string }) {
  const t = useTranslations('invoicing.states');
  return <Status tone={TONES[state]}>{t(state as 'paid')}</Status>;
}

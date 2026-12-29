import { useTranslations } from 'next-intl';
import { Status, type Tone } from '@/components/status';
import type { QuotationState } from '../input';

const TONES: Record<QuotationState, Tone> = {
  draft: 'neutral',
  sent: 'info',
  accepted: 'success',
  rejected: 'danger',
  expired: 'warning',
  converted: 'success'
};

export function QuotationStateTag({ state }: { state: QuotationState }) {
  const t = useTranslations('quotations.states');
  return <Status tone={TONES[state]}>{t(state)}</Status>;
}

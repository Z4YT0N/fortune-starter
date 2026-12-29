import 'server-only';
import { env } from '@/config/env';
import { localPayments } from './local';
import { moyasarPayments } from './moyasar';

export type PaymentPageRequest = {
  /** Minor units: 100 is one riyal. */
  amount: number;
  currency: string;
  description: string;
  /** Where the customer lands afterwards. */
  returnUrl: string;
  /** The gateway calls this when something happens. */
  notifyUrl: string;
};

export type PaymentPageStatus = {
  state: 'open' | 'paid' | 'closed';
  /** Money that really arrived. `id` is the gateway's own payment number. */
  payments: { id: string; amount: number; currency: string }[];
};

/**
 * A hosted payment page. A notification is only a hint: the app always asks the gateway for the status
 * with its own key before it records money, so a forged call cannot mark anything as paid.
 */
export interface PaymentGateway {
  name: string;
  createPage(request: PaymentPageRequest): Promise<{ ref: string; url: string }>;
  status(ref: string): Promise<PaymentPageStatus>;
  /** Nobody can pay this page any more. */
  cancelPage(ref: string): Promise<void>;
}

/** Null when online payment is switched off. */
export function paymentGateway(): PaymentGateway | null {
  const driver = env().PAYMENTS_DRIVER;
  return driver === 'none' ? null : { local: localPayments, moyasar: moyasarPayments }[driver]();
}

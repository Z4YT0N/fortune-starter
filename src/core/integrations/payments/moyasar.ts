import 'server-only';
import { env } from '@/config/env';
import type { PaymentGateway } from './index';

type MoyasarInvoice = {
  id: string;
  url: string;
  status: 'initiated' | 'paid' | 'failed' | 'refunded' | 'canceled' | 'on_hold' | 'expired' | 'voided';
  payments?: { id: string; status: string; amount: number; currency: string }[];
};

/**
 * Moyasar's hosted invoice page (docs.moyasar.com, Invoices API). Written from the documentation and
 * tested against a stand-in server, not against a live account: see docs/guides/integrations.md.
 */
export function moyasarPayments(baseUrl = 'https://api.moyasar.com/v1'): PaymentGateway {
  async function call(path: string, init: RequestInit = {}): Promise<MoyasarInvoice> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Basic ${Buffer.from(`${env().MOYASAR_SECRET_KEY}:`).toString('base64')}`,
        'content-type': 'application/json'
      },
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) throw new Error(`Moyasar answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    return response.json() as Promise<MoyasarInvoice>;
  }
  return {
    name: 'moyasar',
    async createPage({ amount, currency, description, returnUrl, notifyUrl }) {
      const invoice = await call('/invoices', {
        method: 'POST',
        body: JSON.stringify({ amount, currency, description, success_url: returnUrl, back_url: returnUrl, callback_url: notifyUrl })
      });
      return { ref: invoice.id, url: invoice.url };
    },
    async status(ref) {
      const invoice = await call(`/invoices/${encodeURIComponent(ref)}`);
      const received = (invoice.payments ?? []).filter((payment) => payment.status === 'paid' || payment.status === 'captured');
      return {
        state: invoice.status === 'paid' ? 'paid' : ['initiated', 'on_hold', 'failed'].includes(invoice.status) ? 'open' : 'closed',
        payments: received.map(({ id, amount, currency }) => ({ id, amount, currency }))
      };
    },
    async cancelPage(ref) {
      await call(`/invoices/${encodeURIComponent(ref)}/cancel`, { method: 'PUT' });
    }
  };
}

import { ipFrom, networkOf } from '@/core/client-ip';
import { definePublicRoute } from '@/core/context/define-route';
import { limitRate } from '@/core/rate-limit';
import { isId } from '@/lib/validation';
import { syncPaymentPage } from '@/modules/invoicing/payments';

/**
 * The gateway says that something happened to a payment page. The message itself is not read: the status
 * is asked from the gateway with our own key, so a forged call can at most make us look again.
 */
export const POST = definePublicRoute({ because: 'it only triggers a check with the gateway' }, async ({ request, params }) => {
  if (!isId(params.org) || !isId(params.link)) return new Response(null, { status: 404 });
  // For each caller, not for each link: anybody could invent links and fill the table of counters.
  await limitRate(`payment-webhook:${networkOf(ipFrom(request.headers))}`, 600, 600);
  await syncPaymentPage(params.org, params.link);
  return new Response(null, { status: 204 });
});

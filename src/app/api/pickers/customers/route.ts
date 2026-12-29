import { withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { cleanText } from '@/lib/text';
import { findCustomers } from '@/modules/customers/queries';

export const GET = defineRoute({ permission: 'customers.read' }, async ({ request, ctx }) => {
  const q = cleanText(new URL(request.url).searchParams.get('q') ?? '').slice(0, 100);
  return Response.json(await withOrg(ctx, (tx) => findCustomers(tx, q)));
});

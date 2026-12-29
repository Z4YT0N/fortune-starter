import { withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { cleanText } from '@/lib/text';
import { findProducts } from '@/modules/catalog/queries';

export const GET = defineRoute({ permission: 'products.read' }, async ({ request, ctx }) => {
  const q = cleanText(new URL(request.url).searchParams.get('q') ?? '').slice(0, 100);
  return Response.json(await withOrg(ctx, (tx) => findProducts(tx, q)));
});

import { defineRoute } from '@/core/context/define-route';
import { withOrg } from '@/core/context/context';
import { cleanText } from '@/lib/text';
import { moduleServers } from '@/modules/server';

export const GET = defineRoute({ permission: null }, async ({ request, ctx }) => {
  const q = cleanText(new URL(request.url).searchParams.get('q') ?? '').slice(0, 100);
  if (q.length < 2) return Response.json([]);
  const providers = moduleServers.flatMap((module) => module.search ?? []).filter((provider) => ctx.can(provider.permission));
  const groups = await withOrg(ctx, async (tx) => {
    const found = [];
    // One connection runs one query at a time.
    for (const provider of providers) found.push({ group: provider.group, hits: await provider.find(tx, q, ctx) });
    return found;
  });
  return Response.json(groups.filter((group) => group.hits.length));
});

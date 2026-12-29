import { definePublicRoute } from '@/core/context/define-route';
import { clientIp } from '@/core/context/context';
import { withContext } from '@/core/db/client';
import { documentResponse, renderSource } from '@/core/documents/serve';
import { openShareLink } from '@/core/documents/share';
import { AppError } from '@/core/errors';
import { networkOf } from '@/core/client-ip';
import { limitRate } from '@/core/rate-limit';

/** The customer's door to one document: the same PDF, by a signed link instead of an account. */
export const GET = definePublicRoute({ because: 'the link is signed by us, names one document and expires' }, async ({ params }) => {
  await limitRate(`share:${networkOf(await clientIp())}`, 60, 600);
  const target = openShareLink(params.token);
  if (!target) throw new AppError('not_found');
  const document = await withContext(
    { system: true, orgId: target.orgId },
    (tx) => renderSource(tx, target.orgId, target.type, target.id, { inlineFonts: true, shared: true }),
    { snapshot: true }
  );
  if (!document) throw new AppError('not_found');
  return documentResponse(document, 'pdf', false);
});

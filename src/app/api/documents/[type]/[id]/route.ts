import { withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { documentResponse, documentSource, renderSource } from '@/core/documents/serve';
import { AppError } from '@/core/errors';
import { isId } from '@/lib/validation';

/** /api/documents/invoice/<id>?format=html | pdf (&download=1) */
export const GET = defineRoute({ permission: null }, async ({ request, ctx, params }) => {
  const source = documentSource(params.type);
  if (!source || !isId(params.id)) throw new AppError('not_found');
  if (!ctx.can(source.permission)) throw new AppError('forbidden');
  const query = new URL(request.url).searchParams;
  const format = query.get('format') === 'html' ? 'html' : 'pdf';
  const document = await withOrg(ctx, (tx) => renderSource(tx, ctx.org.id, params.type, params.id, { inlineFonts: format === 'pdf' }));
  if (!document) throw new AppError('not_found');
  return documentResponse(document, format, query.has('download'));
});

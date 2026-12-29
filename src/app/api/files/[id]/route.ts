import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { withOrg } from '@/core/context/context';
import { defineRoute } from '@/core/context/define-route';
import { AppError } from '@/core/errors';
import { readFile } from '@/core/files/files';
import { FILE_KINDS } from '@/core/files/kinds';
import { files } from '@/core/files/schema';
import { fileStorage } from '@/core/integrations/storage';
import { z } from '@/lib/validation';

const idOf = (value: string) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError('not_found');
  return parsed.data;
};

/** Opens a file. Row-level security decides whether this person may see it; if not, it does not exist. */
export const GET = defineRoute({ permission: null }, async ({ ctx, params }) => {
  const id = idOf(params.id);
  const [file] = await withOrg(ctx, (tx) =>
    tx
      .select()
      .from(files)
      .where(and(eq(files.id, id), isNotNull(files.readyAt)))
  );
  const stored = file && (await readFile(file));
  if (!stored) throw new AppError('not_found');
  const place = FILE_KINDS[file.mimeType]?.inline ? 'inline' : 'attachment';
  return new Response(stored.body, {
    headers: {
      'content-type': file.mimeType,
      'content-length': String(stored.size),
      'content-disposition': `${place}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      // Whatever the content is, it cannot run in our origin.
      'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
    }
  });
});

/** Receives the content for storage that has no upload address of its own (the local driver). */
export const PUT = defineRoute({ permission: null }, async ({ ctx, params, request }) => {
  const id = idOf(params.id);
  const [file] = await withOrg(ctx, (tx) =>
    tx
      .select()
      .from(files)
      .where(and(eq(files.id, id), eq(files.createdBy, ctx.user.id), isNull(files.readyAt)))
  );
  if (!file) throw new AppError('not_found');
  if (Number(request.headers.get('content-length')) !== file.size) throw new AppError('file_size');
  const content = new Uint8Array(await request.arrayBuffer());
  if (content.length !== file.size || !FILE_KINDS[file.mimeType]?.signature(content)) throw new AppError('file_type');
  await fileStorage().write(file.storageKey, content, file.mimeType);
  return new Response(null, { status: 204 });
});

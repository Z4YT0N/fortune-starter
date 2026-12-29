import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { withContext, type Tx } from '../db/client';
import { AppError } from '../errors';
import { fileStorage } from '../integrations/storage';
import { defineJob, enqueue } from '../jobs/jobs';
import { extensionOf, FILE_KINDS, MAX_FILE_SIZE } from './kinds';
import { files } from './schema';

export type FileRow = typeof files.$inferSelect;

export const filesOf = (tx: Tx, scope: string, entityId: string) =>
  tx
    .select({ id: files.id, name: files.name, size: files.size, mimeType: files.mimeType, createdAt: files.createdAt })
    .from(files)
    .where(and(eq(files.scope, scope), eq(files.entityId, entityId), isNotNull(files.readyAt)))
    .orderBy(asc(files.createdAt));

/** Opens the content that was checked. The address for uploading lives a few minutes longer than the check. */
export async function readFile(file: Pick<FileRow, 'storageKey' | 'storageVersion'>) {
  const stored = await fileStorage().read(file.storageKey);
  return stored && stored.version === file.storageVersion ? stored : null;
}

export type UploadRequest = { scope: string; entityId: string; name: string; mimeType: string; size: number };

/** Step one: reserves the file. Row-level security checks that the person may write in this scope. */
export async function reserveFile(tx: Tx, who: { orgId: string; userId: string }, request: UploadRequest) {
  const kind = FILE_KINDS[request.mimeType];
  if (!kind || !kind.extensions.includes(extensionOf(request.name))) throw new AppError('file_type');
  if (request.size <= 0 || request.size > MAX_FILE_SIZE) throw new AppError('file_size');
  const id = randomUUID();
  const storageKey = `${who.orgId}/${id}`;
  await tx.insert(files).values({ id, orgId: who.orgId, storageKey, createdBy: who.userId, ...request });
  const url = await fileStorage().uploadUrl(storageKey, { contentType: request.mimeType, size: request.size });
  return { id, url: url ?? `/api/files/${id}` };
}

/** Step three, after the content has arrived: checks that it is what was announced, then makes it visible. */
export async function confirmFile(tx: Tx, id: string) {
  const [file] = await tx
    .select()
    .from(files)
    .where(and(eq(files.id, id), isNull(files.readyAt)));
  if (!file) throw new AppError('not_found');
  const stored = await fileStorage().read(file.storageKey);
  if (!stored) throw new AppError('file_missing');
  const head = await firstBytes(stored.body, 16);
  if (stored.size !== file.size || !FILE_KINDS[file.mimeType]?.signature(head)) throw new AppError('file_type');
  const [ready] = await tx.update(files).set({ readyAt: new Date(), storageVersion: stored.version }).where(eq(files.id, id)).returning({ id: files.id });
  if (!ready) throw new AppError('forbidden');
  return file;
}

async function firstBytes(body: ReadableStream<Uint8Array>, count: number) {
  const reader = body.getReader();
  let bytes = new Uint8Array();
  while (bytes.length < count) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes = new Uint8Array([...bytes, ...value.subarray(0, count)]);
  }
  await reader.cancel();
  return bytes;
}

/** Removes the row now and the content a moment later, only if the transaction commits. */
export async function removeFile(tx: Tx, id: string) {
  const [file] = await tx.delete(files).where(eq(files.id, id)).returning();
  if (!file) throw new AppError('not_found');
  await enqueue(tx, deleteStoredFile, { key: file.storageKey }, { orgId: file.orgId });
  return file;
}

export const deleteStoredFile = defineJob({
  type: 'files.delete',
  payload: z.object({ key: z.string() }),
  run: ({ payload }) => fileStorage().delete(payload.key)
});

/** Uploads that were started and never finished. */
export async function deleteAbandonedUploads(orgId: string) {
  await withContext({ system: true, orgId }, async (tx) => {
    const old = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await tx
      .delete(files)
      .where(and(isNull(files.readyAt), lt(files.createdAt, old)))
      .returning();
    for (const row of rows) await enqueue(tx, deleteStoredFile, { key: row.storageKey }, { orgId });
  });
}

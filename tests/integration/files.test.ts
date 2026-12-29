import { createServer, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { confirmFile, reserveFile } from '@/core/files/files';
import { files } from '@/core/files/schema';
import { fileStorage } from '@/core/integrations/storage';
import { s3Storage } from '@/core/integrations/storage/s3';
import { as, DENIED, expectCode, newMember, newOrg } from './helpers';

let co: Awaited<ReturnType<typeof newOrg>>;
beforeAll(async () => {
  co = await newOrg();
});

describe('files', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const upload = (who: { userId: string; orgId: string }, request: Partial<Parameters<typeof reserveFile>[2]> = {}, content: Buffer = png) =>
    as(who, async (tx) => {
      const { id } = await reserveFile(tx, who, {
        scope: 'customers',
        entityId: randomUUID(),
        name: 'photo.png',
        mimeType: 'image/png',
        size: content.length,
        ...request
      });
      const [row] = await tx.select().from(files).where(eq(files.id, id));
      await fileStorage().write(row.storageKey, content, row.mimeType);
      return confirmFile(tx, id);
    });

  it('are what they say they are', async () => {
    await expectCode(upload(co), 'no error');
    await expectCode(upload(co, {}, Buffer.from('<script>alert(1)</script>')), 'file_type');
    await expectCode(upload(co, { name: 'page.html', mimeType: 'text/html' }), 'file_type');
    await expectCode(upload(co, { name: 'photo.exe' }), 'file_type');
    await expectCode(upload(co, { size: 11 * 1024 * 1024 }), 'file_size');
    // Announced smaller than it is.
    await expectCode(upload(co, { size: 5 }), 'file_type');
  });

  it('follow the permissions of the record they belong to', async () => {
    const file = await upload(co);
    const seller = await newMember(co.orgId, ['customers.read']);
    const outsider = await newMember(co.orgId, ['products.read']);
    const stranger = await newOrg();
    const see = async (who: { userId: string; orgId: string }) => (await as(who, (tx) => tx.select().from(files).where(eq(files.id, file.id)))).length;
    expect([await see(seller), await see(outsider), await see(stranger)]).toEqual([1, 0, 0]);
    await expectCode(upload(seller), DENIED);
    expect(await as(seller, (tx) => tx.delete(files).where(eq(files.id, file.id)).returning())).toEqual([]);
  });
});

describe('a file store such as S3', () => {
  // Stands in for the store: keeps what it is given and sends it back with the same headers.
  const objects = new Map<string, { body: Buffer; encoding?: string }>();
  let server: Server;
  let etag: string | null = '"1"';
  beforeAll(async () => {
    server = createServer(async (request, response) => {
      const key = new URL(request.url!, 'http://store').pathname;
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      if (request.method === 'PUT') objects.set(key, { body: Buffer.concat(chunks), encoding: request.headers['content-encoding'] });
      const found = objects.get(key)!;
      if (etag) response.setHeader('etag', etag);
      if (found.encoding) response.setHeader('content-encoding', found.encoding);
      response.end(request.method === 'GET' ? found.body : undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const { env } = await import('@/config/env');
    Object.assign(env(), { S3_ENDPOINT: `http://127.0.0.1:${port}`, S3_BUCKET: 'files', S3_ACCESS_KEY_ID: 'key', S3_SECRET_ACCESS_KEY: 'secret' });
  });
  afterAll(() => server.close());

  it('gives a signed address for one upload, and refuses content nobody can check', async () => {
    const store = s3Storage();
    const upload = async (key: string, body: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) => {
      const url = (await store.uploadUrl(key, { contentType: 'image/png', size: body.length }))!;
      expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
      await fetch(url, { method: 'PUT', body, headers: { 'content-type': 'image/png', ...headers } });
    };
    await upload('a/plain', new Uint8Array([1, 2, 3]));
    expect(await store.read('a/plain')).toMatchObject({ version: '"1"' });
    // A small file that becomes a large one when it is read.
    await upload('a/packed', new Uint8Array(gzipSync(Buffer.alloc(1_000_000))), { 'content-encoding': 'gzip' });
    await expect(store.read('a/packed')).rejects.toMatchObject({ code: 'file_type' });
    etag = null;
    await expect(store.read('a/plain')).rejects.toThrow('ETag');
  });
});

import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { confirmFile, reserveFile } from '@/core/files/files';
import { files } from '@/core/files/schema';
import { fileStorage } from '@/core/integrations/storage';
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

import { eq } from 'drizzle-orm';
import { withContext } from '@/core/db/client';
import { addDays } from '@/lib/dates';
import { demoDocuments } from '../invoicing/seed';
import type { Demo } from '../types';
import { quotationInput } from './input';
import { quotations } from './schema';
import { convertQuotation, saveQuotation } from './service';

export async function seed(demo: Demo) {
  const { me, ctx, today, random } = demo;
  const document = await demoDocuments(demo);
  for (let index = 0; index < 18; index++) {
    const issueDate = addDays(today, -58 + index * 3 + Math.floor(random() * 3));
    const status = index < 4 ? 'rejected' : index < 9 ? 'accepted' : index < 16 ? 'sent' : 'draft';
    await withContext(me, async (tx) => {
      const id = await saveQuotation(tx, ctx, quotationInput.parse({ ...document(), issueDate, validUntil: addDays(issueDate, 15) }));
      if (status !== 'draft') await tx.update(quotations).set({ status }).where(eq(quotations.id, id));
      if (index === 5 || index === 6) await convertQuotation(tx, ctx, id);
    });
  }
}

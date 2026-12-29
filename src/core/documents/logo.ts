import 'server-only';
import { eq } from 'drizzle-orm';
import type { Tx } from '../db/client';
import { files } from '../files/schema';
import { readFile } from '../files/files';

/** The organisation's logo inside the document, so that a PDF needs no request for it. */
export async function logoData(tx: Tx, logoFileId: string | null): Promise<string | null> {
  if (!logoFileId) return null;
  const [file] = await tx.select().from(files).where(eq(files.id, logoFileId));
  const stored = file && (await readFile(file));
  if (!stored) return null;
  const bytes = Buffer.from(await new Response(stored.body).arrayBuffer());
  return `data:${file.mimeType};base64,${bytes.toString('base64')}`;
}

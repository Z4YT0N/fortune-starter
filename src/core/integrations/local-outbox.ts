import 'server-only';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type LocalMessage = {
  id: string;
  sentAt: string;
  channel: 'email' | 'whatsapp';
  to: string;
  subject?: string;
  text: string;
  html?: string;
  attachments?: { filename: string; size: number }[];
};

const folder = () => path.resolve(/* turbopackIgnore: true */ process.cwd(), '.data', 'outbox');

export async function saveLocalMessage(message: Omit<LocalMessage, 'id' | 'sentAt'>) {
  const sentAt = new Date().toISOString();
  const id = `${sentAt.replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 8)}`;
  await mkdir(folder(), { recursive: true });
  await writeFile(path.join(folder(), `${id}.json`), JSON.stringify({ id, sentAt, ...message }, null, 2), 'utf8');
}

export async function readLocalMessages(limit = 50): Promise<LocalMessage[]> {
  const names = await readdir(folder()).catch(() => []);
  const latest = names
    .filter((name) => name.endsWith('.json'))
    .toSorted()
    .toReversed()
    .slice(0, limit);
  return Promise.all(latest.map(async (name) => JSON.parse(await readFile(path.join(folder(), name), 'utf8')) as LocalMessage));
}

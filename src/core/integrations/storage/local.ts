import 'server-only';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { env } from '@/config/env';
import type { FileStorage } from './index';

/** A folder on the server's disk. Fine for one server; include the folder in backups. */
export function localStorage(): FileStorage {
  const root = path.resolve(/* turbopackIgnore: true */ env().STORAGE_DIR);
  const locate = (key: string) => {
    const file = path.resolve(root, key);
    if (!file.startsWith(root + path.sep)) throw new Error('Storage key leaves the storage folder');
    return file;
  };
  return {
    uploadUrl: async () => null,
    async write(key, content) {
      const file = locate(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Once only: a second, slower upload must not replace content that was already checked.
      await writeFile(file, content, { flag: 'wx' });
    },
    async read(key) {
      const file = locate(key);
      const info = await stat(file).catch(() => null);
      if (!info) return null;
      return { version: null, size: info.size, body: Readable.toWeb(createReadStream(file)) as unknown as ReadableStream<Uint8Array> };
    },
    delete: (key) => rm(locate(key), { force: true })
  };
}

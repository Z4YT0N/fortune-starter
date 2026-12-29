import 'server-only';
import { env } from '@/config/env';
import { localStorage } from './local';
import { s3Storage } from './s3';

/**
 * Where file contents live. Keys are made by the app and contain no user input. Nothing here is public:
 * reading always goes through /api/files, which checks access first.
 */
export interface FileStorage {
  /**
   * Address the browser sends the content to with PUT. Null when the content should come through our own
   * route instead, which is what local storage does.
   */
  uploadUrl(key: string, options: { contentType: string; size: number }): Promise<string | null>;
  write(key: string, content: Uint8Array, contentType: string): Promise<void>;
  /** `version` changes with the content. Null when nobody but the app can write to the store. */
  read(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number; version: string | null } | null>;
  delete(key: string): Promise<void>;
}

const drivers = { local: localStorage, s3: s3Storage };
let storage: FileStorage | undefined;
export const fileStorage = () => (storage ??= drivers[env().STORAGE_DRIVER]());

import 'server-only';
import { AwsClient } from 'aws4fetch';
import { env } from '@/config/env';
import { AppError } from '@/core/errors';
import type { FileStorage } from './index';

/**
 * Any S3-compatible store: AWS S3, Cloudflare R2, MinIO, Supabase Storage. The bucket must be private and
 * allow PUT from the app's origin in its CORS rules.
 */
export function s3Storage(): FileStorage {
  const { S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env();
  const client = new AwsClient({
    accessKeyId: S3_ACCESS_KEY_ID!,
    secretAccessKey: S3_SECRET_ACCESS_KEY!,
    region: S3_REGION,
    service: 's3'
  });
  const address = (key: string) => `${S3_ENDPOINT!.replace(/\/$/, '')}/${S3_BUCKET}/${key}`;
  const request = async (key: string, init: RequestInit) => {
    const response = await client.fetch(address(key), { ...init, signal: AbortSignal.timeout(30_000) });
    if (!response.ok && response.status !== 404) throw new Error(`Storage answered ${response.status} to ${init.method}`);
    return response;
  };
  return {
    async uploadUrl(key, { contentType, size }) {
      const url = new URL(address(key));
      url.searchParams.set('X-Amz-Expires', '300');
      // Size and type are part of the signature: the browser cannot send something else.
      const signed = await client.sign(url.toString(), {
        method: 'PUT',
        headers: { 'content-type': contentType, 'content-length': String(size) },
        aws: { signQuery: true, allHeaders: true }
      });
      return signed.url;
    },
    async write(key, content, contentType) {
      await request(key, { method: 'PUT', body: content as BodyInit, headers: { 'content-type': contentType } });
    },
    async read(key) {
      const response = await request(key, { method: 'GET' });
      if (response.status === 404 || !response.body) return null;
      // `fetch` would unpack it: a small file that was checked could become gigabytes in memory.
      if (response.headers.get('content-encoding')) throw new AppError('file_type');
      const version = response.headers.get('etag');
      // Without it nobody would notice content that was replaced after the check.
      if (!version) throw new Error('The file store sends no ETag');
      return { body: response.body, size: Number(response.headers.get('content-length')), version };
    },
    async delete(key) {
      await request(key, { method: 'DELETE' });
    }
  };
}

import 'server-only';
import { eq } from 'drizzle-orm';
import { moduleServers } from '@/modules/server';
import type { Tx } from '../db/client';
import { organisations } from '../organisations/schema';
import { readSettings } from '../settings/settings';
import { logoData } from './logo';
import { htmlToPdf } from './pdf';
import { documentSettings } from './settings';

/** A document type a module can print. `render` returns null when the record does not exist. */
export type DocumentSource = {
  permission: string;
  render: (tx: Tx, id: string, tools: RenderTools) => Promise<{ html: string; name: string } | null>;
};
export type RenderTools = {
  org: typeof organisations.$inferSelect;
  settings: ReturnType<typeof documentSettings.schema.parse>;
  logo: string | null;
  inlineFonts: boolean;
  /** Asked through a customer's link. Return null for what the customer must not see yet. */
  shared?: boolean;
};

export const documentSource = (type: string): DocumentSource | undefined => Object.assign({}, ...moduleServers.map((module) => module.documents ?? {}))[type];

export async function renderSource(tx: Tx, orgId: string, type: string, id: string, options: Pick<RenderTools, 'inlineFonts' | 'shared'>) {
  const source = documentSource(type);
  if (!source) return null;
  const [org] = await tx.select().from(organisations).where(eq(organisations.id, orgId));
  if (!org) return null;
  const settings = await readSettings(tx, orgId, documentSettings);
  return source.render(tx, id, { org, settings, logo: await logoData(tx, org.logoFileId), ...options });
}

/** Ready to send: the browser shows a PDF in place, or saves it with `download`. */
export async function documentResponse(document: { html: string; name: string }, format: 'html' | 'pdf', download: boolean) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  if (format === 'html') {
    return new Response(document.html, {
      headers: {
        ...headers,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'self'; frame-ancestors 'self'"
      }
    });
  }
  const file = await htmlToPdf(document.html);
  return new Response(new Uint8Array(file), {
    headers: {
      ...headers,
      'content-type': 'application/pdf',
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(`${document.name}.pdf`)}`
    }
  });
}

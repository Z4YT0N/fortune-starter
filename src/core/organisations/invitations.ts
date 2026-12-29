import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { rawDb } from '../db/client';

export const INVITATION_DAYS = 7;

export const newInvitationToken = () => {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashInvitationToken(token), expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000) };
};

export const hashInvitationToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type InvitationPreview = { email: string; name: string; org_name: string; org_name_en: string | null; has_account: boolean };

/** What the invitation page may show. Null for a link that is wrong, used, withdrawn or too old. */
export async function previewInvitation(token: string): Promise<InvitationPreview | null> {
  const { rows } = await rawDb().execute<InvitationPreview>(sql`select * from app.invitation_preview(${hashInvitationToken(token)})`);
  return rows[0] ?? null;
}

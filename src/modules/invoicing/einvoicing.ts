import 'server-only';
import type { Tx } from '@/core/db/client';
import type { invoices } from './schema';

export type IssuedInvoice = typeof invoices.$inferSelect;

/**
 * The extension point for ZATCA phase two ("integration phase").
 *
 * This kit covers phase one: invoice content, Arabic, sequence and QR tags 1 to 5. It does NOT cover
 * phase two: no XML, cryptographic stamp, hash chain, clearance or reporting. A client in a phase-two wave
 * needs that built before going live; docs/guides/zatca.md lists what it takes.
 *
 * `afterIssue` runs in the transaction that issues a document. `issueSeq` is already a gap-free counter
 * over invoices and credit notes, `id` is a UUID and the row can never change again: the three things a
 * phase-two implementation builds on. Enqueue a job here; do not call the authority inside the transaction.
 */
export interface EInvoicing {
  afterIssue(tx: Tx, invoice: IssuedInvoice): Promise<void>;
}

export const einvoicing: EInvoicing = {
  afterIssue: async () => {}
};

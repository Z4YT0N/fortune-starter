import type { Locale } from '@/config/app';
import type core from '@/messages/ar.json';
import { moduleMessages, type ModuleMessages } from '@/modules/messages';

export type Messages = typeof core & ModuleMessages;

/** The platform's messages with one namespace per installed module. */
export async function loadMessages(locale: Locale): Promise<Messages> {
  const [base, modules] = await Promise.all([import(`@/messages/${locale}.json`), moduleMessages(locale)]);
  return { ...base.default, ...modules };
}

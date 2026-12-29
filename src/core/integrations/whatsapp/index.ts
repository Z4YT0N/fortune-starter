import 'server-only';
import { env } from '@/config/env';
import { saveLocalMessage } from '../local-outbox';
import { metaWhatsApp } from './meta';

/**
 * WhatsApp only lets a business open a conversation with a template approved in advance, so a message is
 * a template name with its variables. `preview` is the readable text, for the local outbox and the logs.
 */
export type WhatsAppMessage = {
  /** International number, digits only: 9665XXXXXXXX. */
  to: string;
  template: string;
  language: string;
  variables: string[];
  preview: string;
};

export interface WhatsAppSender {
  send(message: WhatsAppMessage): Promise<void>;
}

const local = (): WhatsAppSender => ({
  send: ({ to, preview, template }) => saveLocalMessage({ channel: 'whatsapp', to, subject: template, text: preview })
});

const drivers = { local, meta: metaWhatsApp };
let sender: WhatsAppSender | undefined;
export const whatsappSender = () => (sender ??= drivers[env().WHATSAPP_DRIVER]());

/** "0551234567" and "+966 55 123 4567" become "966551234567". Null when it cannot be a mobile number. */
export function whatsappNumber(phone: string | null | undefined, countryCode = '966'): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^00/, '');
  const full = digits.startsWith('0') ? countryCode + digits.slice(1) : digits;
  return full.length >= 11 && full.length <= 15 ? full : null;
}

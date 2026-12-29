import 'server-only';
import { env } from '@/config/env';
import type { WhatsAppSender } from './index';

/** WhatsApp Business Platform (Cloud API). Not verified against a live account: see docs/guides/integrations.md. */
export const metaWhatsApp = (baseUrl = 'https://graph.facebook.com/v27.0'): WhatsAppSender => ({
  async send({ to, template, language, variables }) {
    const response = await fetch(`${baseUrl}/${env().WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env().WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          components: [{ type: 'body', parameters: variables.map((text) => ({ type: 'text', text })) }]
        }
      })
    });
    if (!response.ok) throw new Error(`WhatsApp answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
});

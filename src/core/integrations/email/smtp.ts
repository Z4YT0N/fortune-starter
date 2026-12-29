import 'server-only';
import { createTransport } from 'nodemailer';
import { env } from '@/config/env';
import type { EmailSender } from './index';

export function smtpEmail(): EmailSender {
  const transport = createTransport(env().SMTP_URL);
  return {
    async send(message) {
      await transport.sendMail({ from: env().EMAIL_FROM, ...message });
    }
  };
}

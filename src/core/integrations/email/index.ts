import 'server-only';
import { env } from '@/config/env';
import { localEmail } from './local';
import { smtpEmail } from './smtp';

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

/** To add a provider: implement this, add it to `drivers` and to EMAIL_DRIVER in `src/config/env.ts`. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

const drivers: Record<ReturnType<typeof env>['EMAIL_DRIVER'], () => EmailSender> = { local: localEmail, smtp: smtpEmail };

let sender: EmailSender | undefined;
export const emailSender = () => (sender ??= drivers[env().EMAIL_DRIVER]());

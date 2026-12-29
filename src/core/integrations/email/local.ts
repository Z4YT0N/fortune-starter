import 'server-only';
import { saveLocalMessage } from '../local-outbox';
import type { EmailSender } from './index';

/** Writes messages to `.data/outbox`. In development they can be read at /dev/outbox. */
export const localEmail = (): EmailSender => ({
  async send({ attachments = [], ...message }) {
    await saveLocalMessage({
      channel: 'email',
      ...message,
      attachments: attachments.map((file) => ({ filename: file.filename, size: file.content.length }))
    });
  }
});

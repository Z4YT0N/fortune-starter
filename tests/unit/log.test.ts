import { Writable } from 'node:stream';
import { DrizzleQueryError } from 'drizzle-orm';
import pino from 'pino';
import { expect, it } from 'vitest';
import { logOptions } from '@/core/log';

it('writes a failed query without the values that were in it', () => {
  let line = '';
  const log = pino(
    logOptions,
    new Writable({
      write(chunk, _, done) {
        line += String(chunk);
        done();
      }
    })
  );
  log.level = 'error';
  const reason = Object.assign(new Error('duplicate key value violates unique constraint "users_email_unique"'), {
    detail: 'Key (email)=(person@example.test) already exists.'
  });
  log.error(
    { err: new DrizzleQueryError('insert into users (name, email) values ($1, $2)', ['Sara', 'person@example.test'], reason), password: 'secret-1' },
    'failed'
  );
  expect(line).toContain('insert into users');
  expect(line).toContain('duplicate key value');
  expect(line).not.toContain('person@example.test');
  expect(line).not.toContain('Sara');
  expect(line).not.toContain('secret-1');
});

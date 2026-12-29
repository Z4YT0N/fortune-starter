/**
 * `pnpm create-admin`: the first owner of a new installation. There is no default account and no default
 * password. In an installation that already has an owner it prints an invitation link instead, which is
 * also the way back in when every owner has lost access.
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { existsSync } from 'node:fs';
import pg from 'pg';

if (existsSync('.env')) process.loadEnvFile('.env');
const { values } = parseArgs({
  options: { name: { type: 'string' }, email: { type: 'string' }, org: { type: 'string' }, 'org-en': { type: 'string' }, help: { type: 'boolean' } }
});
if (values.help) {
  console.log(`Creates the first owner and the company. Asks for what is not given:
  --name "..."  --email "..."  --org "company name"  --org-en "its English name"
  The password is asked for, or read from ADMIN_PASSWORD.`);
  process.exit(0);
}

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (label: string, given?: string) => {
  if (given !== undefined) return given;
  if (!process.stdin.isTTY) throw new Error(`"${label}" is missing, and there is no terminal to ask in. See: pnpm create-admin --help`);
  return (await prompt.question(`${label}: `)).trim();
};

/** Reads the password from ADMIN_PASSWORD, or asks without showing it. */
async function askPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) throw new Error('Set ADMIN_PASSWORD, because there is no terminal to ask in.');
  const output = process.stdout as NodeJS.WriteStream & { write: (text: string) => boolean };
  const write = output.write.bind(output);
  write('Password (10 characters or more): ');
  output.write = () => true;
  const password = await prompt.question('');
  output.write = write;
  write('\n');
  return password;
}

const owner = new pg.Client({ connectionString: process.env.DATABASE_MIGRATION_URL });
await owner.connect();
const { rows } = await owner.query<{ org: string; role: string }>(
  'select o.id as org, r.id as role from organisations o join roles r on r.org_id = o.id and r.is_owner order by o.created_at limit 1'
);

// The rest works as the app does, and the app refuses to run while it can see the owner's login.
delete process.env.DATABASE_MIGRATION_URL;
const { closeDb } = await import('@/core/db/client');
try {
  const name = await ask('Name', values.name);
  const email = await ask('E-mail', values.email);
  if (rows[0]) {
    const { newInvitationToken } = await import('@/core/organisations/invitations');
    const { normalizeEmail } = await import('@/lib/text');
    const { token, tokenHash, expiresAt } = newInvitationToken();
    await owner.query('update invitations set revoked_at = now() where org_id = $1 and email = $2 and accepted_at is null and revoked_at is null', [
      rows[0].org,
      normalizeEmail(email)
    ]);
    await owner.query('insert into invitations (org_id, email, name, role_id, token_hash, expires_at) values ($1, $2, $3, $4, $5, $6)', [
      rows[0].org,
      normalizeEmail(email),
      name,
      rows[0].role,
      tokenHash,
      expiresAt
    ]);
    console.log(`There is an organisation already. This link makes ${email} an owner of it (valid for 7 days, works once):`);
    console.log(`${process.env.APP_URL}/invite/${token}`);
  } else {
    const org = await ask('Company name', values.org);
    const orgEn = process.stdin.isTTY ? await ask('Company name in English (may stay empty)', values['org-en']) : values['org-en'];
    const password = await askPassword();
    if (password.length < 10) throw new Error('The password needs at least 10 characters.');
    const { createOwner } = await import('./lib/accounts');
    await createOwner({ name, email, password }, { name: org, nameEn: orgEn || undefined });
    console.log(`Done. Sign in at ${process.env.APP_URL} as ${email}.`);
  }
} finally {
  prompt.close();
  await closeDb();
  await owner.end();
}

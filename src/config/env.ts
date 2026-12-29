import { z } from 'zod';

const optional = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();
const flag = z
  .enum(['true', 'false', ''])
  .default('false')
  .transform((value) => value === 'true');

/** Every environment variable the app reads, with its meaning in `.env.example`. */
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_URL: z.url().transform((url) => url.replace(/\/$/, '')),
    AUTH_SECRET: z.string().min(32, 'AUTH_SECRET needs at least 32 characters'),
    DATABASE_URL: z.string().min(1),
    /** The owner's login. Read by migrations and command-line tools only. */
    DATABASE_MIGRATION_URL: optional,
    DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
    CLIENT_IP_HEADER: z.string().default('x-forwarded-for'),
    TRUSTED_PROXIES: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      ),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),

    JOBS: z.enum(['inline', 'cron']).default('inline'),
    CRON_SECRET: optional,

    EMAIL_DRIVER: z.enum(['local', 'smtp']).default('local'),
    EMAIL_FROM: z.string().default('no-reply@example.test'),
    SMTP_URL: optional,

    WHATSAPP_DRIVER: z.enum(['local', 'meta']).default('local'),
    WHATSAPP_PHONE_ID: optional,
    WHATSAPP_TOKEN: optional,

    PAYMENTS_DRIVER: z.enum(['none', 'local', 'moyasar']).default('local'),
    MOYASAR_SECRET_KEY: optional,

    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_DIR: z.string().default('.data/files'),
    S3_ENDPOINT: optional,
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,

    CHROME_PATH: optional,
    ALLOW_LOCAL_DRIVERS: flag
  })
  .superRefine((env, ctx) => {
    const need = (key: keyof typeof env, when: string) => {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `required when ${when}` });
    };
    if (env.EMAIL_DRIVER === 'smtp') need('SMTP_URL', 'EMAIL_DRIVER=smtp');
    if (env.WHATSAPP_DRIVER === 'meta') {
      need('WHATSAPP_PHONE_ID', 'WHATSAPP_DRIVER=meta');
      need('WHATSAPP_TOKEN', 'WHATSAPP_DRIVER=meta');
    }
    if (env.PAYMENTS_DRIVER === 'moyasar') need('MOYASAR_SECRET_KEY', 'PAYMENTS_DRIVER=moyasar');
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) need(key, 'STORAGE_DRIVER=s3');
    }
    if (env.JOBS === 'cron') need('CRON_SECRET', 'JOBS=cron');
    // The owner can switch every rule of the database off, so a server that people reach must not know it.
    if (env.NODE_ENV === 'production' && env.DATABASE_MIGRATION_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_MIGRATION_URL'],
        message: 'must not be given to the running app; only migrations and command-line tools use it'
      });
    }
    // A relative folder would sit inside the release and disappear with the next one.
    if (env.NODE_ENV === 'production' && env.STORAGE_DRIVER === 'local' && !/^(\/|[A-Za-z]:[\\/])/.test(env.STORAGE_DIR)) {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_DIR'], message: 'must be an absolute path in production' });
    }
    // The local e-mail and payment drivers are for development: one writes messages to disk, the other
    // marks invoices as paid without any money. Production must opt in, for example on a staging server.
    if (env.NODE_ENV === 'production' && !env.ALLOW_LOCAL_DRIVERS) {
      if (env.EMAIL_DRIVER === 'local') ctx.addIssue({ code: 'custom', path: ['EMAIL_DRIVER'], message: 'local is not allowed in production' });
      if (env.PAYMENTS_DRIVER === 'local') ctx.addIssue({ code: 'custom', path: ['PAYMENTS_DRIVER'], message: 'local is not allowed in production' });
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Read lazily, so `next build` needs no secrets. A wrong or missing value stops the server at boot. */
export function env(): Env {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Environment is not valid:\n${problems.join('\n')}\nSee .env.example.`);
  }
  cached = result.data;
  return cached;
}

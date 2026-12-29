import pino, { type LoggerOptions } from 'pino';

/**
 * A failed query carries its values: names, phone numbers, amounts. The log keeps the statement and the
 * reason, not the values.
 */
function withoutValues(error: unknown): unknown {
  if (!error || typeof error !== 'object') return error;
  const { params: _, query: __, cause, detail: ___, ...rest } = error as Record<string, unknown>;
  for (const key of ['message', 'stack']) {
    if (typeof rest[key] === 'string') rest[key] = rest[key].replace(/\nparams: [\s\S]*?(?=\n {4}at |$)/, '');
  }
  return cause ? { ...rest, cause: withoutValues(cause) } : rest;
}

/** One JSON object per line on stdout. Secrets and personal contact details are masked. */
export const logOptions: LoggerOptions = {
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  redact: {
    paths: ['password', 'token', 'secret', 'authorization', 'cookie', '*.password', '*.token', '*.secret', '*.authorization', '*.cookie'],
    censor: '[hidden]'
  },
  serializers: { err: (error: unknown) => withoutValues(pino.stdSerializers.errWithCause(error as Error)) }
};
export const log = pino(logOptions);

import { env } from '@/config/env';

/** The address of the caller, from the header the proxy in front of the app writes. The last entry is the proxy's own. */
export const ipFrom = (headers: Headers | undefined) => headers?.get(env().CLIENT_IP_HEADER)?.split(',').at(-1)?.trim() || null;

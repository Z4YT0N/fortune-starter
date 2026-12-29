import { isIPv6 } from 'node:net';
import { env } from '@/config/env';

/** The address of the caller, from the header the proxy in front of the app writes. The last entry is the proxy's own. */
export const ipFrom = (headers: Headers | undefined) => headers?.get(env().CLIENT_IP_HEADER)?.split(',').at(-1)?.trim() || null;

/**
 * The caller as a key for rate limits. One IPv6 connection owns at least 2^64 addresses, so the network counts there and
 * not the single address.
 */
export function networkOf(ip: string | null) {
  if (!ip || !isIPv6(ip)) return ip ?? 'unknown';
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [start, end] = ip.split('%')[0].toLowerCase().split('::');
  const head = start ? start.split(':') : [];
  // `::` stands for as many zeros as are missing.
  const missing = end === undefined ? 0 : 8 - head.length - (end ? end.split(':').length : 0);
  const groups = [...head, ...Array.from({ length: missing }, () => '0'), ...(end ? end.split(':') : [])];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

const UNSAFE_PROTOCOLS_PREFIX = /^(javascript|data|file|ftp|blob|about|vbscript|chrome|chrome-extension):/i;

export class UrlValidationError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code = 'INVALID_URL', statusCode = 400) {
    super(message);
    this.name = 'UrlValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Normalizes user-entered URL input and verifies protocol + basic syntax.
 */
export function normalizeAndValidateUrl(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new UrlValidationError('Please enter a website URL.', 'EMPTY_URL');
  }
  if (trimmed.length > 2048) {
    throw new UrlValidationError('URL exceeds maximum length of 2048 characters.', 'URL_TOO_LONG');
  }
  if (UNSAFE_PROTOCOLS_PREFIX.test(trimmed)) {
    throw new UrlValidationError('Only public http:// and https:// URLs are allowed.', 'UNSAFE_PROTOCOL');
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new UrlValidationError('The URL format appears invalid. Example: https://example.com', 'MALFORMED_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UrlValidationError('Only HTTP and HTTPS protocols are permitted.', 'UNSAFE_PROTOCOL');
  }

  if (parsed.username || parsed.password) {
    throw new UrlValidationError('URLs with embedded credentials are not allowed.', 'CREDENTIALS_NOT_ALLOWED');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new UrlValidationError('URL must include a valid domain or hostname.', 'MISSING_HOST');
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new UrlValidationError('Access to local or internal network hostnames is blocked.', 'BLOCKED_HOST', 403);
  }

  if (net.isIP(hostname) && isBlockedIp(hostname)) {
    throw new UrlValidationError('Access to private, loopback, or metadata IP addresses is blocked.', 'SSRF_BLOCKED_IP', 403);
  }

  return parsed;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, CGNAT, multicast, or cloud metadata range.
 */
export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  const ipVersion = net.isIP(ip);
  if (ipVersion === 0) {
    return true;
  }

  if (ipVersion === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;

    // 0.0.0.0/8 (Current network)
    if (a === 0) return true;
    // 10.0.0.0/8 (Private)
    if (a === 10) return true;
    // 100.64.0.0/10 (Carrier-grade NAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 127.0.0.0/8 (Loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (Link-local & Cloud metadata 169.254.169.254)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 (Private)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (a === 192 && b === 0 && c === 0) return true;
    // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 0 && c === 2) return true;
    // 192.168.0.0/16 (Private)
    if (a === 192 && b === 168) return true;
    // 198.18.0.0/15 (Benchmarking)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 198.51.100.0/24 (TEST-NET-2)
    if (a === 198 && b === 51 && c === 100) return true;
    // 203.0.113.0/24 (TEST-NET-3)
    if (a === 203 && b === 0 && c === 113) return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved/Broadcast)
    if (a >= 224) return true;

    return false;
  }

  // IPv6 checks
  if (ip === '::' || ip === '::1') return true;

  // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      return isBlockedIp(tail);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isBlockedIp(ipv4);
    }
    return true;
  }

  // Expand first hextet to inspect prefix ranges
  const firstGroup = ip.split(':')[0];
  const firstVal = firstGroup ? parseInt(firstGroup, 16) : 0;
  // fc00::/7 (Unique local address)
  if ((firstVal & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-local)
  if ((firstVal & 0xffc0) === 0xfe80) return true;
  // ff00::/8 (Multicast)
  if ((firstVal & 0xff00) === 0xff00) return true;

  return false;
}

export interface SafeUrlResolution {
  url: URL;
  addresses: string[];
}

/**
 * Validates URL syntax, resolves DNS, and ensures no resolved IP points
 * to a private, loopback, link-local, or cloud metadata address.
 */
export async function assertSafePublicUrl(
  rawInput: string,
  lookupFn: (hostname: string) => Promise<{ address: string }[]> = (hostname) =>
    dns.lookup(hostname, { all: true, verbatim: true })
): Promise<SafeUrlResolution> {
  const url = normalizeAndValidateUrl(rawInput);
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new UrlValidationError('Target IP address is restricted.', 'SSRF_BLOCKED_IP', 403);
    }
    return { url, addresses: [hostname] };
  }

  let records: { address: string }[];
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new UrlValidationError(
      `Could not resolve domain "${hostname}". Verify the URL is spelled correctly and publicly reachable.`,
      'DNS_RESOLUTION_FAILED',
      400
    );
  }

  if (!records || records.length === 0) {
    throw new UrlValidationError(`Domain "${hostname}" returned no DNS records.`, 'DNS_EMPTY', 400);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new UrlValidationError(
        `Blocked request because "${hostname}" resolves to a restricted network address.`,
        'SSRF_BLOCKED_DNS',
        403
      );
    }
  }

  return {
    url,
    addresses: records.map((r) => r.address),
  };
}

// =============================================================================
// URL VALIDATOR - SSRF prevention for media URL validation
// =============================================================================

/** Maximum allowed URL length */
const MAX_URL_LENGTH = 2048;

/**
 * Known media providers whose domains are allowed.
 * Patterns support exact match or wildcard subdomain (*.example.com).
 */
const ALLOWED_MEDIA_DOMAINS: readonly string[] = [
  // UAZApi
  "media.uazapi.com",
  // WhatsApp CDN
  "*.whatsapp.net",
  "*.whatsapp.com",
  // Meta / Facebook CDN
  "*.fbcdn.net",
  "*.fbsbx.com",
  // Instagram CDN
  "*.cdninstagram.com",
  // Z-API
  "*.z-api.io",
  // Evolution API (self-hosted, HTTPS required)
  // No fixed domain — validated by HTTPS requirement
  // Supabase Storage (own infrastructure)
  "*.supabase.co",
  "*.supabase.in",
  // Cloudinary (used for TTS audio)
  "res.cloudinary.com",
  // OpenAI / Google APIs (not media downloads, but safe)
  "api.openai.com",
  "generativelanguage.googleapis.com",
  "storage.googleapis.com",
  // ElevenLabs (TTS)
  "api.elevenlabs.io",
  // Upstash (not media, but safe)
  "*.upstash.io",
];

/**
 * Private/internal IPv4 CIDR blocks that must be blocked (RFC 1918 + special ranges).
 * Stored as [prefix, mask_bits] tuples for fast bitwise comparison.
 */
const PRIVATE_IPV4_RANGES: ReadonlyArray<readonly [number, number]> = [
  // Loopback: 127.0.0.0/8
  [0x7f000000, 8],
  // RFC 1918: 10.0.0.0/8
  [0x0a000000, 8],
  // RFC 1918: 172.16.0.0/12
  [0xac100000, 12],
  // RFC 1918: 192.168.0.0/16
  [0xc0a80000, 16],
  // Link-local: 169.254.0.0/16
  [0xa9fe0000, 16],
  // Unspecified: 0.0.0.0/8
  [0x00000000, 8],
  // Broadcast / multicast: 240.0.0.0/4
  [0xf0000000, 4],
  // Multicast: 224.0.0.0/4
  [0xe0000000, 4],
];

/** Parse dotted-decimal IPv4 string into a 32-bit integer, or null if invalid. */
function parseIPv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;

  let value = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255 || part === "") return null;
    value = (value << 8) | n;
  }
  // JS bitwise ops work on signed 32-bit — convert to unsigned
  return value >>> 0;
}

/** Returns true if the IPv4 address falls in any private/reserved range. */
function isPrivateIPv4(ip: string): boolean {
  const addr = parseIPv4(ip);
  if (addr === null) return false;

  for (const [prefix, bits] of PRIVATE_IPV4_RANGES) {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if ((addr & mask) === (prefix & mask)) return true;
  }
  return false;
}

/** Returns true if the hostname is an IPv6 loopback/private address. */
function isPrivateIPv6(hostname: string): boolean {
  // Strip surrounding brackets from IPv6 literals in URLs
  const cleaned = hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;

  const lower = cleaned.toLowerCase();

  // Loopback: ::1
  if (lower === "::1") return true;

  // Unspecified: ::
  if (lower === "::") return true;

  // IPv4-mapped: ::ffff:10.x.x.x etc
  if (lower.startsWith("::ffff:")) {
    const ipv4Part = lower.slice(7);
    if (isPrivateIPv4(ipv4Part)) return true;
  }

  // Unique local (fc00::/7): fc.. or fd..
  if (/^f[cd]/i.test(lower)) return true;

  // Link-local (fe80::/10)
  if (/^fe[89ab]/i.test(lower)) return true;

  return false;
}

/** Returns true if hostname is "localhost" or any variation. */
function isLocalhost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "localhost." ||
    // .local mDNS
    lower.endsWith(".local") ||
    lower.endsWith(".localhost")
  );
}

/**
 * Checks whether a hostname matches an allowed domain pattern.
 * Patterns may be exact (e.g. "res.cloudinary.com") or wildcard-subdomain
 * (e.g. "*.whatsapp.net" matches "mmg.whatsapp.net").
 */
function matchesDomainAllowlist(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  for (const pattern of ALLOWED_MEDIA_DOMAINS) {
    if (pattern.startsWith("*.")) {
      const suffix = pattern.slice(1); // e.g. ".whatsapp.net"
      if (lower === suffix.slice(1) || lower.endsWith(suffix)) return true;
    } else {
      if (lower === pattern) return true;
    }
  }
  return false;
}

export interface UrlValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates a media URL to prevent SSRF attacks.
 *
 * Rules enforced:
 * 1. Max length: 2048 characters
 * 2. HTTPS only (rejects http://, data:, file://, etc.)
 * 3. No private/internal IPv4 ranges (RFC 1918, loopback, link-local, etc.)
 * 4. No IPv6 loopback or private addresses (::1, fc00::/7, fe80::/10, etc.)
 * 5. No localhost (or .local, .localhost)
 * 6. Optional domain allowlist — if the hostname is NOT on the list, the URL
 *    is still accepted (returns valid) but `reason` will be undefined.
 *    Set `requireAllowlist: true` in options to enforce strict allowlist mode.
 */
export function validateMediaUrl(
  url: string,
  options?: { requireAllowlist?: boolean },
): UrlValidationResult {
  // 1. Length check
  if (url.length > MAX_URL_LENGTH) {
    return {
      valid: false,
      reason: `URL exceeds maximum length of ${MAX_URL_LENGTH} characters`,
    };
  }

  // 2. Must be HTTPS
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { valid: false, reason: "Invalid URL format" };
  }

  if (parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Insecure protocol "${parsed.protocol}" — only HTTPS is allowed`,
    };
  }

  const hostname = parsed.hostname;

  // 3. Block localhost variants
  if (isLocalhost(hostname)) {
    return { valid: false, reason: "Requests to localhost are not allowed" };
  }

  // 4. Block private/internal IPv4
  if (isPrivateIPv4(hostname)) {
    return {
      valid: false,
      reason: "Requests to private/internal IP addresses are not allowed",
    };
  }

  // 5. Block private IPv6
  if (isPrivateIPv6(hostname)) {
    return {
      valid: false,
      reason: "Requests to private/internal IPv6 addresses are not allowed",
    };
  }

  // 6. Allowlist check (optional strict mode)
  if (options?.requireAllowlist && !matchesDomainAllowlist(hostname)) {
    return {
      valid: false,
      reason: `Domain "${hostname}" is not in the allowed media providers list`,
    };
  }

  return { valid: true };
}

/**
 * Checks whether a hostname belongs to the known media provider allowlist.
 * Useful for logging purposes without blocking.
 */
export function isAllowedMediaDomain(hostname: string): boolean {
  return matchesDomainAllowlist(hostname);
}

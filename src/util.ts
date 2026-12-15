/** Small shared helpers. Standard web APIs only. */

export const HEX64 = /^[0-9a-f]{64}$/;
export const HEX128 = /^[0-9a-f]{128}$/;

export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && HEX64.test(value);
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i]!.toString(16).padStart(2, '0');
  return out;
}

/** Lowercase hex SHA-256 of the given bytes, via WebCrypto. */
export async function sha256Hex(bytes: Uint8Array | string): Promise<string> {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const digest = await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>);
  return toHex(new Uint8Array(digest));
}

/** Decode standard or URL-safe base64, with or without padding. Returns null on bad input. */
export function decodeBase64(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(input)) return null;
  let b64 = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (b64.length % 4 === 1) return null;
  b64 += '='.repeat((4 - (b64.length % 4)) % 4);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function encodeBase64(bytes: Uint8Array, urlSafe = false): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  const b64 = btoa(bin);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

/** Current Unix time in seconds. */
export function unixNow(): number {
  return Math.floor(Date.now() / 1000);
}


/**
 * Normalise only the scheme and authority of an absolute http(s) URL with
 * `new URL()` (lowercase scheme and host, default port dropped). The path,
 * query and fragment are kept byte for byte. Returns the input unchanged when
 * it is not an absolute http(s) URL.
 */
export function normalizeUrlOrigin(value: string): string {
  const m = /^(https?:\/\/[^/?#]*)(.*)$/is.exec(value);
  if (!m) return value;
  try {
    const url = new URL(m[1]!);
    if (url.username || url.password) return value;
    return url.origin + m[2];
  } catch {
    return value;
  }
}

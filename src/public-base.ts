/**
 * The base URL clients use to reach this server. HTTP uploads and WebSocket
 * uploads both derive it here, so the Blossom `server` tag and the NIP-98 `u`
 * tag are checked against the same value on both paths.
 */
import type { IncomingMessage } from 'http';
import { requestProtocol, trustProxyFn } from './security.js';
import { normalizeUrlOrigin } from './util.js';

export class InvalidPublicUrlError extends Error {}

let cache: { raw: string; value: string | null } | undefined;

/**
 * PUBLIC_URL normalised with `new URL()`: lowercase host, default port
 * dropped, no trailing slash. Null when unset. Throws InvalidPublicUrlError
 * when it is not an http(s) URL.
 */
export function configuredPublicUrl(): string | null {
  const raw = process.env.PUBLIC_URL?.trim() ?? '';
  if (cache?.raw === raw) return cache.value;
  let value: string | null = null;
  if (raw) {
    let url: URL;
    try { url = new URL(raw); } catch { throw new InvalidPublicUrlError('PUBLIC_URL must be an http(s) URL'); }
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) {
      throw new InvalidPublicUrlError('PUBLIC_URL must be an http(s) URL');
    }
    value = (url.origin + url.pathname).replace(/\/+$/, '');
  }
  cache = { raw, value };
  return value;
}

/** Host of a raw request: X-Forwarded-Host when the direct peer is trusted, else Host (same rule as Express req.host). */
function requestHost(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-host'];
  const peer = req.socket.remoteAddress ?? '';
  if (typeof fwd === 'string' && fwd && trustProxyFn()(peer, 0)) {
    return fwd.split(',')[0].trim();
  }
  return req.headers.host ?? '';
}

/** PUBLIC_URL when set, otherwise the request scheme and host (following TRUST_PROXY). */
export function publicBase(req: IncomingMessage): string {
  return configuredPublicUrl() ?? normalizeUrlOrigin(`${requestProtocol(req)}://${requestHost(req)}`);
}

/** Lowercase hostname of a base URL, or '' when it cannot be parsed. */
export function publicHostname(base: string): string {
  try { return new URL(base).hostname.toLowerCase(); } catch { return ''; }
}

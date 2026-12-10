/**
 * Upload authorization: every upload must carry a signed Nostr auth event
 * bound to the uploaded bytes, unless UPLOAD_AUTH=off.
 *
 * HTTP POST /upload accepts `Authorization: Nostr <base64 event>` with either
 *  - a Blossom event (kind 24242, t=upload, expiration, x = sha256 of the file), or
 *  - a NIP-98 event (kind 27235, u = exact request URL, method = POST,
 *    payload = sha256 of the file).
 * The WebSocket upload message carries the same header value in
 * `data.authorization`; only Blossom events are accepted there, because
 * NIP-98 describes an HTTP request.
 */
import { BLOSSOM_AUTH_KIND, authCoversBlob, parseAuthHeader, verifyAuth, verifyBlossomAuth, type AuthResult, type AuthScheme, type SignedEvent } from './auth.js';
import { logger } from './utils/logger.js';
import { HEX64, sha256Hex } from './util.js';

export type UploadAuthMode = 'required' | 'off';

/** Optional allowlist hook. Return true to allow uploads from this hex pubkey. */
export type IsAllowed = (pubkey: string) => boolean | Promise<boolean>;

export class InvalidUploadAuthConfigError extends Error {}

/** Read UPLOAD_AUTH. Unset means `required`. Anything else is a startup error. */
export function uploadAuthMode(): UploadAuthMode {
  const raw = (process.env.UPLOAD_AUTH ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'required') return 'required';
  if (raw === 'off') return 'off';
  throw new InvalidUploadAuthConfigError('UPLOAD_AUTH must be "required" or "off"');
}

/**
 * Read UPLOAD_ALLOWED_PUBKEYS (comma separated lowercase hex pubkeys).
 * Returns null when unset (everyone with a valid signature may upload).
 */
export function allowedPubkeysFromEnv(): Set<string> | null {
  const raw = process.env.UPLOAD_ALLOWED_PUBKEYS?.trim();
  if (!raw) return null;
  const keys = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const k of keys) {
    if (!HEX64.test(k)) {
      throw new InvalidUploadAuthConfigError('UPLOAD_ALLOWED_PUBKEYS must list 64 character hex pubkeys');
    }
  }
  return new Set(keys);
}

/** Combine the env allowlist and an optional hook. Both must allow when both are set. */
export function buildIsAllowed(hook?: IsAllowed): IsAllowed | undefined {
  const env = allowedPubkeysFromEnv();
  if (!env && !hook) return undefined;
  return async (pubkey) => {
    if (env && !env.has(pubkey)) return false;
    // Only a strict `true` from the hook allows; any other value refuses.
    if (hook && (await hook(pubkey)) !== true) return false;
    return true;
  };
}

export interface UploadAuthPrecheck {
  header: string | null | undefined;
  /** Absolute URL of the request, for NIP-98. Omit to accept Blossom only. */
  url?: string;
  method?: string;
  /** Lowercase hostname, for Blossom `server` tags. */
  serverDomain?: string;
  isAllowed?: IsAllowed;
  now?: number;
}

export interface UploadAuthRequest extends UploadAuthPrecheck {
  bytes: Uint8Array;
}

export type UploadAuthFailure = { ok: false; status: 400 | 401 | 403 | 500; reason: string };

export type UploadAuthResult = { ok: true; pubkey: string } | UploadAuthFailure;

export type UploadAuthPrecheckResult =
  | { ok: true; pubkey: string; scheme: AuthScheme; event: SignedEvent }
  | UploadAuthFailure;

/**
 * Every check that does not need the uploaded bytes: header, kind, id,
 * signature, time window, verb, server tag, NIP-98 URL and method, allowlist.
 * The event must name a hash (x or payload tag); {@link checkUploadBytes}
 * compares it once the body is read. Never throws.
 */
export async function precheckUploadAuth(req: UploadAuthPrecheck): Promise<UploadAuthPrecheckResult> {
  let result: AuthResult;
  try {
    if (req.url && req.method) {
      result = await verifyAuth(req.header, {
        blossom: { verb: 'upload', serverDomain: req.serverDomain, now: req.now },
        nip98: { url: req.url, method: req.method, requirePayload: true, now: req.now },
      });
    } else {
      const event = parseAuthHeader(req.header);
      if (event && event.kind !== BLOSSOM_AUTH_KIND) {
        return { ok: false, status: 401, reason: 'auth event must be kind 24242' };
      }
      result = await verifyBlossomAuth(req.header, { verb: 'upload', serverDomain: req.serverDomain, now: req.now });
    }
  } catch {
    return { ok: false, status: 401, reason: 'invalid auth event' };
  }
  if (!result.ok) return result;
  if (req.isAllowed) {
    let allowed: boolean;
    try {
      allowed = (await req.isAllowed(result.pubkey)) === true;
    } catch (err) {
      logger.error('Upload allowlist hook failed:', err);
      return { ok: false, status: 500, reason: 'upload authorization check failed' };
    }
    if (!allowed) return { ok: false, status: 403, reason: 'pubkey is not allowed to upload' };
  }
  return result;
}

/** Compare a prechecked event's x (Blossom) or payload (NIP-98) tag with the bytes. */
export async function checkUploadBytes(
  auth: { scheme: AuthScheme; event: SignedEvent },
  bytes: Uint8Array,
): Promise<UploadAuthResult> {
  const sha256 = await sha256Hex(bytes);
  if (authCoversBlob(auth, sha256)) return { ok: true, pubkey: auth.event.pubkey };
  return {
    ok: false,
    status: 401,
    reason: auth.scheme === 'blossom' ? 'auth event x tag does not match the blob' : 'auth event payload tag does not match the body',
  };
}

/** Verify an upload authorization against the actual bytes. Never throws. */
export async function verifyUploadAuth(req: UploadAuthRequest): Promise<UploadAuthResult> {
  const pre = await precheckUploadAuth(req);
  if (!pre.ok) return pre;
  try {
    return await checkUploadBytes(pre, req.bytes);
  } catch {
    return { ok: false, status: 401, reason: 'invalid auth event' };
  }
}

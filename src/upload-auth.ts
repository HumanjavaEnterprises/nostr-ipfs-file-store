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
import { BLOSSOM_AUTH_KIND, parseAuthHeader, verifyAuth, verifyBlossomAuth, type AuthResult } from './auth.js';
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
    if (hook && !(await hook(pubkey))) return false;
    return true;
  };
}

export interface UploadAuthRequest {
  header: string | null | undefined;
  bytes: Uint8Array;
  /** Absolute URL of the request, for NIP-98. Omit to accept Blossom only. */
  url?: string;
  method?: string;
  /** Lowercase hostname, for Blossom `server` tags. */
  serverDomain?: string;
  isAllowed?: IsAllowed;
  now?: number;
}

export type UploadAuthResult =
  | { ok: true; pubkey: string }
  | { ok: false; status: 400 | 401 | 403; reason: string };

/** Verify an upload authorization against the actual bytes. Never throws. */
export async function verifyUploadAuth(req: UploadAuthRequest): Promise<UploadAuthResult> {
  try {
    const sha256 = await sha256Hex(req.bytes);
    let result: AuthResult;
    if (req.url && req.method) {
      result = await verifyAuth(req.header, {
        blossom: { verb: 'upload', sha256, serverDomain: req.serverDomain, now: req.now },
        nip98: { url: req.url, method: req.method, payloadSha256: sha256, now: req.now },
      });
    } else {
      const event = parseAuthHeader(req.header);
      if (event && event.kind !== BLOSSOM_AUTH_KIND) {
        return { ok: false, status: 401, reason: 'auth event must be kind 24242' };
      }
      result = await verifyBlossomAuth(req.header, { verb: 'upload', sha256, serverDomain: req.serverDomain, now: req.now });
    }
    if (!result.ok) return result;
    if (req.isAllowed && !(await req.isAllowed(result.pubkey))) {
      return { ok: false, status: 403, reason: 'pubkey is not allowed to upload' };
    }
    return { ok: true, pubkey: result.pubkey };
  } catch {
    return { ok: false, status: 401, reason: 'invalid auth event' };
  }
}

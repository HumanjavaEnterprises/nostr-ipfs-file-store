/**
 * Verification of `Authorization: Nostr <token>` headers.
 *
 * Two schemes are supported:
 *  - Blossom authorization events (kind 24242, BUD-01 / BUD-11)
 *  - NIP-98 HTTP auth events (kind 27235)
 *
 * Every check returns a discriminated result and never throws on bad input.
 * The event id is always recomputed from the event body; the claimed id is
 * never trusted on its own.
 */
import { verifySignature } from 'nostr-crypto-utils';
import { HEX128, HEX64, decodeBase64, isSha256Hex, normalizeUrlOrigin, sha256Hex, unixNow } from './util.js';

export const BLOSSOM_AUTH_KIND = 24242;
export const NIP98_AUTH_KIND = 27235;

export type BlossomVerb = 'upload' | 'get' | 'list' | 'delete';
export type AuthScheme = 'blossom' | 'nip98';

export interface SignedEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

export type UnsignedEvent = Omit<SignedEvent, 'id' | 'pubkey' | 'sig'> & { pubkey?: string };

export type AuthResult =
  | { ok: true; pubkey: string; scheme: AuthScheme; event: SignedEvent }
  | { ok: false; status: 400 | 401; reason: string };

/** Largest Authorization header we are willing to decode. */
const MAX_HEADER_LENGTH = 16 * 1024;

const fail = (reason: string, status: 400 | 401 = 401): AuthResult => ({ ok: false, status, reason });

/** Values of every tag named `name`. */
export function tagValues(event: SignedEvent, name: string): string[] {
  const out: string[] = [];
  for (const tag of event.tags) if (tag[0] === name && tag.length > 1) out.push(tag[1]!);
  return out;
}

/** The single value of tag `name`, or null if it is absent or repeated. */
function singleTag(event: SignedEvent, name: string): string | null {
  const values = tagValues(event, name);
  return values.length === 1 ? values[0]! : null;
}

function isSignedEventShape(value: unknown): value is SignedEvent {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    HEX64.test(e.id) &&
    typeof e.pubkey === 'string' &&
    HEX64.test(e.pubkey) &&
    typeof e.sig === 'string' &&
    HEX128.test(e.sig) &&
    typeof e.created_at === 'number' &&
    Number.isSafeInteger(e.created_at) &&
    e.created_at >= 0 &&
    typeof e.kind === 'number' &&
    Number.isSafeInteger(e.kind) &&
    e.kind >= 0 &&
    typeof e.content === 'string' &&
    Array.isArray(e.tags) &&
    e.tags.every((t) => Array.isArray(t) && t.every((v) => typeof v === 'string'))
  );
}

/** NIP-01 event id: sha256 of the canonical serialisation. */
export function computeEventId(event: Omit<SignedEvent, 'id' | 'sig'>): Promise<string> {
  return sha256Hex(
    JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]),
  );
}

/**
 * Decode an `Authorization: Nostr <token>` header into a structurally valid
 * event. The token may be standard or URL-safe base64. Returns null on any
 * malformed input. This does NOT check the id or signature.
 */
export function parseAuthHeader(header: string | null | undefined): SignedEvent | null {
  if (!header || header.length > MAX_HEADER_LENGTH) return null;
  const match = /^Nostr\s+(\S+)\s*$/i.exec(header);
  if (!match) return null;
  const bytes = decodeBase64(match[1]!);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  return isSignedEventShape(parsed) ? parsed : null;
}

/** Recompute the id and verify the BIP-340 signature. */
export async function verifyEventIntegrity(event: SignedEvent): Promise<boolean> {
  try {
    // Recompute first: nostr-crypto-utils' verifySignature also checks the id,
    // but it logs to the console on mismatch, and we want no library output.
    if ((await computeEventId(event)) !== event.id) return false;
    return await verifySignature(event);
  } catch {
    return false;
  }
}

export interface BlossomAuthOptions {
  /** The action the endpoint performs; must equal the event's `t` tag. */
  verb: BlossomVerb;
  /**
   * Blob hash the request targets. For `upload`/`delete` an `x` tag must equal
   * it. When omitted for those verbs, at least one well-formed `x` tag must
   * exist and the caller is responsible for matching it later
   * (see {@link authCoversBlob}).
   */
  sha256?: string;
  /** Server domain (lowercase hostname). If the event has `server` tags, one must match. */
  serverDomain?: string;
  /** Unix seconds. Defaults to the system clock. */
  now?: number;
  /** Allowed clock skew for `created_at` in the future, in seconds. Default 60. */
  skewSeconds?: number;
}

/** Verify a Blossom (kind 24242) authorization header. */
export async function verifyBlossomAuth(
  header: string | null | undefined,
  opts: BlossomAuthOptions,
): Promise<AuthResult> {
  if (!header) return fail('missing Authorization header');
  const event = parseAuthHeader(header);
  if (!event) return fail('malformed Authorization header');
  return checkBlossomEvent(event, opts);
}

async function checkBlossomEvent(event: SignedEvent, opts: BlossomAuthOptions): Promise<AuthResult> {
  if (event.kind !== BLOSSOM_AUTH_KIND) return fail('auth event must be kind 24242');
  if (!(await verifyEventIntegrity(event))) return fail('invalid auth event id or signature');
  const now = opts.now ?? unixNow();
  const skew = opts.skewSeconds ?? 60;
  if (event.created_at > now + skew) return fail('auth event created_at is in the future');
  const expiration = singleTag(event, 'expiration');
  if (expiration === null || !/^\d{1,15}$/.test(expiration)) {
    return fail('auth event needs exactly one numeric expiration tag');
  }
  if (Number(expiration) <= now) return fail('auth event has expired');
  if (singleTag(event, 't') !== opts.verb) return fail(`auth event t tag must be "${opts.verb}"`);

  const servers = tagValues(event, 'server');
  if (servers.length > 0 && (!opts.serverDomain || !servers.includes(opts.serverDomain))) {
    return fail('auth event is scoped to a different server');
  }

  if (opts.verb === 'upload' || opts.verb === 'delete') {
    const xs = tagValues(event, 'x');
    if (opts.sha256 !== undefined) {
      if (!xs.includes(opts.sha256)) return fail('auth event x tag does not match the blob');
    } else if (!xs.some(isSha256Hex)) {
      return fail('auth event needs an x tag');
    }
  } else if (opts.verb === 'get' && opts.sha256 !== undefined) {
    // x tags are optional for get, but when present they scope the token.
    const xs = tagValues(event, 'x');
    if (xs.length > 0 && !xs.includes(opts.sha256)) {
      return fail('auth event x tag does not match the blob');
    }
  }
  return { ok: true, pubkey: event.pubkey, scheme: 'blossom', event };
}

export interface Nip98AuthOptions {
  /**
   * Absolute request URL; must equal the `u` tag. Scheme and host are compared
   * case-insensitively and a default port is ignored; path and query must match exactly.
   */
  url: string;
  /** HTTP method; must equal the `method` tag. */
  method: string;
  /**
   * sha256 hex of the request body. When given, the `payload` tag must equal it.
   */
  payloadSha256?: string;
  /**
   * Require a `payload` tag (for requests with a body). Defaults to true when
   * `payloadSha256` is given. With `requirePayload` and no `payloadSha256`,
   * the caller must compare the tag after hashing (see {@link authCoversBlob}).
   */
  requirePayload?: boolean;
  /** Unix seconds. Defaults to the system clock. */
  now?: number;
  /** Maximum |now - created_at| in seconds. Default 60. */
  maxAgeSeconds?: number;
}

/** Verify a NIP-98 (kind 27235) authorization header. */
export async function verifyNip98Auth(
  header: string | null | undefined,
  opts: Nip98AuthOptions,
): Promise<AuthResult> {
  if (!header) return fail('missing Authorization header');
  const event = parseAuthHeader(header);
  if (!event) return fail('malformed Authorization header');
  return checkNip98Event(event, opts);
}

async function checkNip98Event(event: SignedEvent, opts: Nip98AuthOptions): Promise<AuthResult> {
  if (event.kind !== NIP98_AUTH_KIND) return fail('auth event must be kind 27235');
  if (!(await verifyEventIntegrity(event))) return fail('invalid auth event id or signature');
  const now = opts.now ?? unixNow();
  const maxAge = opts.maxAgeSeconds ?? 60;
  if (Math.abs(now - event.created_at) > maxAge) return fail('auth event is outside the time window');
  const u = singleTag(event, 'u');
  if (u === null || normalizeUrlOrigin(u) !== normalizeUrlOrigin(opts.url)) return fail('auth event u tag does not match the request URL');
  if (singleTag(event, 'method') !== opts.method.toUpperCase()) {
    return fail('auth event method tag does not match the request method');
  }
  const requirePayload = opts.requirePayload ?? opts.payloadSha256 !== undefined;
  const payload = singleTag(event, 'payload');
  if (requirePayload && (payload === null || !isSha256Hex(payload))) {
    return fail('auth event needs a payload tag');
  }
  if (opts.payloadSha256 !== undefined && payload !== null && payload !== opts.payloadSha256) {
    return fail('auth event payload tag does not match the body');
  }
  return { ok: true, pubkey: event.pubkey, scheme: 'nip98', event };
}

export type AnyAuthOptions = {
  blossom: BlossomAuthOptions;
  nip98: Nip98AuthOptions;
};

/**
 * Verify a header that may carry either scheme; the event kind picks which.
 */
export async function verifyAuth(
  header: string | null | undefined,
  opts: AnyAuthOptions,
): Promise<AuthResult> {
  if (!header) return fail('missing Authorization header');
  const event = parseAuthHeader(header);
  if (!event) return fail('malformed Authorization header');
  if (event.kind === BLOSSOM_AUTH_KIND) return checkBlossomEvent(event, opts.blossom);
  if (event.kind === NIP98_AUTH_KIND) return checkNip98Event(event, opts.nip98);
  return fail('unsupported auth event kind');
}

/**
 * Whether a verified auth result covers a blob with the given sha256:
 * a Blossom `x` tag or the NIP-98 `payload` tag must equal it.
 */
export function authCoversBlob(auth: { scheme: AuthScheme; event: SignedEvent }, sha256: string): boolean {
  if (auth.scheme === 'blossom') return tagValues(auth.event, 'x').includes(sha256);
  return singleTag(auth.event, 'payload') === sha256;
}

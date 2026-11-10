/**
 * Client for a Blossom server. It signs auth events through a caller-supplied
 * signer, so private keys never pass through this library.
 */
import { BLOSSOM_AUTH_KIND, type BlossomVerb, type SignedEvent, type UnsignedEvent } from './auth.js';
import type { BlobDescriptor } from './server.js';
import type { FetchLike } from './storage.js';
import { encodeBase64, isSha256Hex, sha256Hex, unixNow } from './util.js';

/** Signs an event template (e.g. a NIP-07 extension, a NIP-46 bunker, or a local key). */
export type Signer = (event: UnsignedEvent) => Promise<SignedEvent>;

export interface BlobClientOptions {
  serverUrl: string;
  signer: Signer;
  fetch?: FetchLike;
  /** Lifetime of auth events in seconds. Default 60. */
  expiresIn?: number;
}

export class BlobClientError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`blob server answered ${status}${reason ? `: ${reason}` : ''}`);
    this.name = 'BlobClientError';
  }
}

export interface BlobClient {
  upload(data: Uint8Array, opts?: { type?: string }): Promise<BlobDescriptor>;
  /** Download a blob; null when the server answers 404. */
  get(sha256: string, opts?: { auth?: boolean }): Promise<Uint8Array | null>;
  list(pubkey: string, opts?: { cursor?: string; limit?: number; auth?: boolean }): Promise<BlobDescriptor[]>;
  delete(sha256: string): Promise<void>;
}

export function createBlobClient(opts: BlobClientOptions): BlobClient {
  const base = opts.serverUrl.replace(/\/+$/, '');
  const domain = new URL(base).hostname.toLowerCase();
  const doFetch: FetchLike = opts.fetch ?? ((req) => fetch(req));
  const expiresIn = opts.expiresIn ?? 60;

  async function authHeader(verb: BlossomVerb, sha256?: string): Promise<string> {
    const now = unixNow();
    const tags = [
      ['t', verb],
      ['expiration', String(now + expiresIn)],
      ['server', domain],
    ];
    if (sha256) tags.push(['x', sha256]);
    const signed = await opts.signer({
      kind: BLOSSOM_AUTH_KIND,
      created_at: now,
      tags,
      content: `${verb[0]!.toUpperCase()}${verb.slice(1)} Blob`,
    });
    // BUD-11 encodes the token as URL-safe base64 without padding.
    return `Nostr ${encodeBase64(new TextEncoder().encode(JSON.stringify(signed)), true)}`;
  }

  async function send(req: Request): Promise<Response> {
    const res = await doFetch(req);
    if (!res.ok && res.status !== 404) {
      await res.body?.cancel().catch(() => undefined);
      throw new BlobClientError(res.status, res.headers.get('x-reason') ?? '');
    }
    return res;
  }

  const requireHex64 = (value: string, what: string): void => {
    if (!isSha256Hex(value)) throw new TypeError(`${what} must be 64 lowercase hex characters`);
  };

  return {
    async upload(data, uploadOpts = {}) {
      const sha256 = await sha256Hex(data);
      const res = await send(
        new Request(`${base}/upload`, {
          method: 'PUT',
          headers: {
            Authorization: await authHeader('upload', sha256),
            'Content-Type': uploadOpts.type ?? 'application/octet-stream',
            'X-SHA-256': sha256,
          },
          body: data as Uint8Array<ArrayBuffer>,
        }),
      );
      if (res.status === 404) throw new BlobClientError(404, res.headers.get('x-reason') ?? '');
      return (await res.json()) as BlobDescriptor;
    },

    async get(sha256, getOpts = {}) {
      requireHex64(sha256, 'sha256');
      const headers: Record<string, string> = {};
      if (getOpts.auth) headers.Authorization = await authHeader('get', sha256);
      const res = await send(new Request(`${base}/${sha256}`, { headers }));
      if (res.status === 404) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
      return new Uint8Array(await res.arrayBuffer());
    },

    async list(pubkey, listOpts = {}) {
      requireHex64(pubkey, 'pubkey');
      const query = new URLSearchParams();
      if (listOpts.cursor) query.set('cursor', listOpts.cursor);
      if (listOpts.limit !== undefined) query.set('limit', String(listOpts.limit));
      const qs = query.toString() ? `?${query.toString()}` : '';
      const headers: Record<string, string> = {};
      if (listOpts.auth) headers.Authorization = await authHeader('list');
      const res = await send(new Request(`${base}/list/${pubkey}${qs}`, { headers }));
      if (res.status === 404) throw new BlobClientError(404, res.headers.get('x-reason') ?? '');
      return (await res.json()) as BlobDescriptor[];
    },

    async delete(sha256) {
      requireHex64(sha256, 'sha256');
      const res = await send(
        new Request(`${base}/${sha256}`, {
          method: 'DELETE',
          headers: { Authorization: await authHeader('delete', sha256) },
        }),
      );
      await res.body?.cancel().catch(() => undefined);
      if (res.status === 404) throw new BlobClientError(404, res.headers.get('x-reason') ?? '');
    },
  };
}

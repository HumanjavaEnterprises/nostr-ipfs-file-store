/**
 * A Blossom (BUD-01 / BUD-02) blob server as a standard fetch handler:
 * `(req: Request) => Promise<Response>`.
 */
import { authCoversBlob, verifyAuth, verifyBlossomAuth, type AuthResult } from './auth.js';
import type { BlobIndex, BlobRecord } from './index-store.js';
import type { BlobStorage } from './storage.js';
import { extensionFor, isSha256Hex, normalizeMime, sha256Hex, unixNow } from './util.js';

export interface BlobDescriptor {
  url: string;
  sha256: string;
  size: number;
  type: string;
  uploaded: number;
  /** Storage identifier (an IPFS CID with {@link KuboStorage}). */
  cid: string;
}

export interface BlobServerOptions {
  storage: BlobStorage;
  index: BlobIndex;
  /** Public base URL clients use to reach this server, e.g. `https://cdn.example.com`. */
  publicUrl: string;
  /** Upload size limit in bytes. Default 25 MiB. */
  maxBytes?: number;
  /** Allowed MIME types for uploads. Entries may end in `/*`. Default: any. */
  allowedTypes?: string[];
  /** Upload allowlist. Return false to answer 403. */
  isAllowed?: (pubkey: string) => boolean | Promise<boolean>;
  /** Require `get` / `list` auth for reads. Default false (blobs are public). */
  requireAuthForGet?: boolean;
  /** Clock in Unix seconds (for tests). */
  now?: () => number;
  /** Called with unexpected errors (storage/index failures) before a 500 is returned. */
  onError?: (err: unknown) => void;
}

export const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
const MAX_LIST_LIMIT = 1000;

/** Types a browser could execute or render as a document on the blob origin. */
const ACTIVE_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/xml',
  'application/xml',
  'text/javascript',
  'application/javascript',
  'application/ecmascript',
  'text/ecmascript',
]);

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'X-Reason, Content-Length, Content-Type, Accept-Ranges',
};

const BLOB_PATH = /^\/([0-9a-f]{64})(?:\.[a-z0-9]{1,16})?$/;
const LIST_PATH = /^\/list\/([0-9a-f]{64})$/;

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', ...extra },
  });
}

function error(status: number, reason: string, extra: Record<string, string> = {}): Response {
  return json({ message: reason }, status, { 'X-Reason': reason, ...extra });
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Read a body stream, failing with 413 as soon as it exceeds `max` bytes. */
async function readLimited(body: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError(413, `blob exceeds ${max} bytes`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function typeAllowed(type: string, allowed: string[] | undefined): boolean {
  if (!allowed) return true;
  return allowed.some((a) => {
    const rule = a.toLowerCase();
    return rule.endsWith('/*') ? type.startsWith(rule.slice(0, -1)) : rule === type;
  });
}

/** Create the request handler. */
export function createBlobServer(opts: BlobServerOptions): (req: Request) => Promise<Response> {
  const { storage, index } = opts;
  const publicBase = new URL(opts.publicUrl);
  const publicUrl = publicBase.href.replace(/\/+$/, '');
  const basePath = publicBase.pathname.replace(/\/+$/, '');
  const serverDomain = publicBase.hostname.toLowerCase();
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const clock = opts.now ?? unixNow;

  const describe = (r: BlobRecord): BlobDescriptor => ({
    url: `${publicUrl}/${r.sha256}.${extensionFor(r.type)}`,
    sha256: r.sha256,
    size: r.size,
    type: r.type,
    uploaded: r.uploaded,
    cid: r.cid,
  });

  const authFail = (a: Extract<AuthResult, { ok: false }>) => error(a.status, a.reason);

  async function getBlob(req: Request, sha256: string): Promise<Response> {
    if (opts.requireAuthForGet) {
      const auth = await verifyBlossomAuth(req.headers.get('authorization'), {
        verb: 'get',
        sha256,
        serverDomain,
        now: clock(),
      });
      if (!auth.ok) return authFail(auth);
    }
    const record = await index.get(sha256);
    if (!record) return error(404, 'blob not found');
    const headers: Record<string, string> = {
      ...CORS,
      'Content-Type': record.type,
      'Content-Length': String(record.size),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      // Auth-gated blobs must not be stored by shared caches.
      'Cache-Control': `${opts.requireAuthForGet ? 'private' : 'public'}, max-age=31536000, immutable`,
    };
    if (ACTIVE_TYPES.has(record.type)) {
      headers['Content-Disposition'] = `attachment; filename="${record.sha256}.${extensionFor(record.type)}"`;
    }
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
    const content = await storage.get(record.cid);
    if (!content) return error(404, 'blob content unavailable');
    return new Response(content as BodyInit, { status: 200, headers });
  }

  async function upload(req: Request, url: URL): Promise<Response> {
    const now = clock();
    const declaredSha = req.headers.get('x-sha-256');
    if (declaredSha !== null && !isSha256Hex(declaredSha)) {
      return error(400, 'X-SHA-256 must be 64 lowercase hex characters');
    }
    const auth = await verifyAuth(req.headers.get('authorization'), {
      blossom: { verb: 'upload', serverDomain, now, ...(declaredSha ? { sha256: declaredSha } : {}) },
      nip98: {
        url: `${publicUrl}${url.pathname.slice(basePath.length)}${url.search}`,
        method: 'PUT',
        requirePayload: true,
        now,
        ...(declaredSha ? { payloadSha256: declaredSha } : {}),
      },
    });
    if (!auth.ok) return authFail(auth);
    if (opts.isAllowed && !(await opts.isAllowed(auth.pubkey))) {
      return error(403, 'pubkey is not allowed to upload');
    }

    const length = req.headers.get('content-length');
    if (length !== null) {
      if (!/^\d+$/.test(length)) return error(400, 'invalid Content-Length');
      if (Number(length) > maxBytes) return error(413, `blob exceeds ${maxBytes} bytes`);
    }
    const type = normalizeMime(req.headers.get('content-type'));
    if (!typeAllowed(type, opts.allowedTypes)) return error(415, `type ${type} is not allowed`);
    if (!req.body) return error(400, 'empty body');

    const bytes = await readLimited(req.body, maxBytes);
    if (bytes.byteLength === 0) return error(400, 'empty body');
    const sha256 = await sha256Hex(bytes);
    if (declaredSha !== null && declaredSha !== sha256) return error(409, 'X-SHA-256 does not match the body');
    if (!authCoversBlob(auth, sha256)) return error(401, 'auth event does not cover this blob');

    const existing = await index.get(sha256);
    if (existing) {
      await index.addOwner(sha256, auth.pubkey);
      return json(describe(existing), 200);
    }
    const { cid } = await storage.put(bytes, { type });
    const record: BlobRecord = { sha256, cid, size: bytes.byteLength, type, uploaded: now, owners: [auth.pubkey] };
    await index.put(record);
    return json(describe(record), 201);
  }

  async function list(req: Request, url: URL, pubkey: string): Promise<Response> {
    if (opts.requireAuthForGet) {
      const auth = await verifyBlossomAuth(req.headers.get('authorization'), {
        verb: 'list',
        serverDomain,
        now: clock(),
      });
      if (!auth.ok) return authFail(auth);
    }
    const cursor = url.searchParams.get('cursor');
    if (cursor !== null && !isSha256Hex(cursor)) return error(400, 'cursor must be a sha256');
    const limitParam = url.searchParams.get('limit');
    if (limitParam !== null && !/^\d{1,6}$/.test(limitParam)) return error(400, 'invalid limit');
    const limit = Math.min(limitParam === null ? MAX_LIST_LIMIT : Number(limitParam), MAX_LIST_LIMIT);
    const records = await index.listByOwner(pubkey, { limit, ...(cursor ? { cursor } : {}) });
    return json(records.map(describe));
  }

  async function remove(req: Request, sha256: string): Promise<Response> {
    const auth = await verifyBlossomAuth(req.headers.get('authorization'), {
      verb: 'delete',
      sha256,
      serverDomain,
      now: clock(),
    });
    if (!auth.ok) return authFail(auth);
    const record = await index.get(sha256);
    if (!record) return error(404, 'blob not found');
    if (!record.owners.includes(auth.pubkey)) return error(403, 'only an owner can delete this blob');
    const remaining = await index.removeOwner(sha256, auth.pubkey);
    if (remaining === 0) {
      await storage.remove(record.cid);
      await index.delete(sha256);
    }
    return new Response(null, { status: 204, headers: CORS });
  }

  return async function handle(req: Request): Promise<Response> {
    const res = await route(req);
    // HEAD responses never carry a body, errors included.
    return req.method.toUpperCase() === 'HEAD' && res.body
      ? new Response(null, { status: res.status, headers: res.headers })
      : res;
  };

  async function route(req: Request): Promise<Response> {
    try {
      const url = new URL(req.url);
      let path = url.pathname;
      if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) path = path.slice(basePath.length);
      const method = req.method.toUpperCase();

      if (method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            ...CORS,
            'Access-Control-Allow-Headers': 'Authorization, *',
            'Access-Control-Allow-Methods': 'GET, HEAD, PUT, DELETE',
            'Access-Control-Max-Age': '86400',
          },
        });
      }
      if (path === '/upload') {
        return method === 'PUT' ? await upload(req, url) : error(405, 'method not allowed', { Allow: 'PUT' });
      }
      const listMatch = LIST_PATH.exec(path);
      if (listMatch) {
        return method === 'GET' ? await list(req, url, listMatch[1]!) : error(405, 'method not allowed', { Allow: 'GET' });
      }
      const blobMatch = BLOB_PATH.exec(path);
      if (blobMatch) {
        if (method === 'GET' || method === 'HEAD') return await getBlob(req, blobMatch[1]!);
        if (method === 'DELETE') return await remove(req, blobMatch[1]!);
        return error(405, 'method not allowed', { Allow: 'GET, HEAD, DELETE' });
      }
      return error(404, 'not found');
    } catch (err) {
      if (err instanceof HttpError) return error(err.status, err.message);
      try {
        opts.onError?.(err);
      } catch {
        // a throwing hook must not break the response
      }
      return error(500, 'internal error');
    }
  }
}

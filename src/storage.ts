/** Blob storage backends. */
import { sha256Hex } from './util.js';

export interface BlobStorage {
  /** Store bytes; returns the content identifier. */
  put(bytes: Uint8Array, meta: { type: string }): Promise<{ cid: string }>;
  /** Fetch content by identifier, or null when it is not available. */
  get(cid: string): Promise<ReadableStream<Uint8Array> | Uint8Array | null>;
  /** Release the content (unpin / delete). Removing unknown content is not an error. */
  remove(cid: string): Promise<void>;
}

export type FetchLike = (input: Request) => Promise<Response>;

export interface KuboStorageOptions {
  /** Kubo RPC base URL, e.g. `http://127.0.0.1:5001`. */
  apiUrl: string;
  /** Custom fetch (for tests, proxies, or service bindings). */
  fetch?: FetchLike;
  /** Pin added content. Default true. */
  pin?: boolean;
  /** Extra headers for every RPC call (e.g. an Authorization header for a gated RPC). */
  headers?: Record<string, string>;
  /** Timeout in ms for add / pin-rm, and for cat until response headers arrive. Default 30000. */
  timeoutMs?: number;
}

export class KuboError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'KuboError';
  }
}

/** CIDv0/v1 characters only, so a cid can never smuggle extra query parameters. */
const CID = /^[A-Za-z0-9]{10,200}$/;

/**
 * Storage on an IPFS Kubo node through its HTTP RPC API
 * (`/api/v0/add`, `/api/v0/cat`, `/api/v0/pin/rm`).
 *
 * The RPC API has admin rights over the node; keep it on a private network.
 */
export class KuboStorage implements BlobStorage {
  private readonly base: string;
  private readonly doFetch: FetchLike;
  private readonly pin: boolean;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(opts: KuboStorageOptions) {
    this.base = opts.apiUrl.replace(/\/+$/, '');
    this.doFetch = opts.fetch ?? ((req) => fetch(req));
    this.pin = opts.pin ?? true;
    this.headers = opts.headers ?? {};
    this.timeoutMs = opts.timeoutMs ?? 30_000;
  }

  private request(path: string, signal: AbortSignal, body?: FormData): Promise<Response> {
    return this.doFetch(
      new Request(`${this.base}/api/v0/${path}`, {
        method: 'POST',
        headers: this.headers,
        body: body ?? null,
        signal,
      }),
    );
  }

  private static async fail(res: Response, op: string): Promise<never> {
    let detail = '';
    try {
      const text = await res.text();
      try {
        detail = String((JSON.parse(text) as { Message?: unknown }).Message ?? text);
      } catch {
        detail = text;
      }
    } catch {
      // ignore unreadable bodies
    }
    throw new KuboError(`kubo ${op} failed (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`, res.status);
  }

  async put(bytes: Uint8Array, meta: { type: string }): Promise<{ cid: string }> {
    const form = new FormData();
    form.append('file', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: meta.type }), 'blob');
    const res = await this.request(
      `add?cid-version=1&pin=${this.pin ? 'true' : 'false'}`,
      AbortSignal.timeout(this.timeoutMs),
      form,
    );
    if (!res.ok) await KuboStorage.fail(res, 'add');
    // Kubo answers with newline-delimited JSON; the last object describes the file.
    const lines = (await res.text()).split('\n').filter((l) => l.trim() !== '');
    let cid: unknown;
    try {
      cid = (JSON.parse(lines[lines.length - 1] ?? '') as { Hash?: unknown }).Hash;
    } catch {
      cid = undefined;
    }
    if (typeof cid !== 'string' || !CID.test(cid)) throw new KuboError('kubo add returned no CID', res.status);
    return { cid };
  }

  async get(cid: string): Promise<ReadableStream<Uint8Array> | null> {
    if (!CID.test(cid)) return null;
    // Only the wait for response headers is time-limited, so large bodies can stream.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), this.timeoutMs);
    let res: Response;
    try {
      res = await this.request(`cat?arg=${encodeURIComponent(cid)}`, controller.signal);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) return null;
    if (!res.ok) await KuboStorage.fail(res, 'cat');
    return res.body;
  }

  async remove(cid: string): Promise<void> {
    if (!CID.test(cid)) return;
    if (!this.pin) return; // nothing was pinned; Kubo's GC reclaims unpinned blocks
    const res = await this.request(`pin/rm?arg=${encodeURIComponent(cid)}`, AbortSignal.timeout(this.timeoutMs));
    if (res.ok) return;
    const err = await KuboStorage.fail(res, 'pin/rm').catch((e: unknown) => e);
    if (err instanceof KuboError && /not pinned/i.test(err.message)) return;
    throw err;
  }
}

/**
 * In-memory storage for tests and development.
 *
 * The identifiers it returns look like `mem:<sha256>`. They are NOT real IPFS
 * CIDs and must not be published as such.
 */
export class MemoryStorage implements BlobStorage {
  private readonly blobs = new Map<string, Uint8Array>();

  async put(bytes: Uint8Array): Promise<{ cid: string }> {
    const cid = `mem:${await sha256Hex(bytes)}`;
    this.blobs.set(cid, bytes.slice());
    return { cid };
  }

  async get(cid: string): Promise<Uint8Array | null> {
    const bytes = this.blobs.get(cid);
    return bytes ? bytes.slice() : null;
  }

  async remove(cid: string): Promise<void> {
    this.blobs.delete(cid);
  }

  /** Number of stored blobs (handy in tests). */
  get size(): number {
    return this.blobs.size;
  }
}

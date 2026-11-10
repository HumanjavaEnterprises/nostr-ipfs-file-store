/** Blob index: maps a blob's sha256 to its storage id, metadata and owners. */

export interface BlobRecord {
  sha256: string;
  cid: string;
  size: number;
  /** MIME type. */
  type: string;
  /** Unix seconds when the blob was first stored. */
  uploaded: number;
  /** Hex pubkeys that uploaded this blob. */
  owners: string[];
}

export interface ListOptions {
  /** sha256 of the last blob on the previous page; that blob is excluded. */
  cursor?: string;
  /** Maximum number of records to return. */
  limit?: number;
}

/**
 * Persistence for blob records. Bring your own (KV, Postgres, ...);
 * {@link MemoryIndex} is the reference implementation.
 */
export interface BlobIndex {
  get(sha256: string): Promise<BlobRecord | null>;
  /** Insert or replace a record. */
  put(record: BlobRecord): Promise<void>;
  addOwner(sha256: string, pubkey: string): Promise<void>;
  /** Remove an owner; resolves to the number of owners left. */
  removeOwner(sha256: string, pubkey: string): Promise<number>;
  /** Records owned by `pubkey`, newest `uploaded` first (ties by sha256). */
  listByOwner(pubkey: string, opts?: ListOptions): Promise<BlobRecord[]>;
  delete(sha256: string): Promise<void>;
}

const newestFirst = (a: BlobRecord, b: BlobRecord): number =>
  b.uploaded - a.uploaded || (a.sha256 < b.sha256 ? -1 : a.sha256 > b.sha256 ? 1 : 0);

const copy = (r: BlobRecord): BlobRecord => ({ ...r, owners: [...r.owners] });

/** In-memory {@link BlobIndex}. State is lost when the process exits. */
export class MemoryIndex implements BlobIndex {
  private readonly records = new Map<string, BlobRecord>();

  async get(sha256: string): Promise<BlobRecord | null> {
    const r = this.records.get(sha256);
    return r ? copy(r) : null;
  }

  async put(record: BlobRecord): Promise<void> {
    this.records.set(record.sha256, { ...record, owners: [...new Set(record.owners)] });
  }

  async addOwner(sha256: string, pubkey: string): Promise<void> {
    const r = this.records.get(sha256);
    if (r && !r.owners.includes(pubkey)) r.owners.push(pubkey);
  }

  async removeOwner(sha256: string, pubkey: string): Promise<number> {
    const r = this.records.get(sha256);
    if (!r) return 0;
    r.owners = r.owners.filter((o) => o !== pubkey);
    return r.owners.length;
  }

  async listByOwner(pubkey: string, opts: ListOptions = {}): Promise<BlobRecord[]> {
    let list = [...this.records.values()].filter((r) => r.owners.includes(pubkey)).sort(newestFirst);
    if (opts.cursor !== undefined) {
      const at = this.records.get(opts.cursor);
      if (!at) return [];
      list = list.filter((r) => newestFirst(at, r) < 0);
    }
    if (opts.limit !== undefined) list = list.slice(0, Math.max(0, opts.limit));
    return list.map(copy);
  }

  async delete(sha256: string): Promise<void> {
    this.records.delete(sha256);
  }
}

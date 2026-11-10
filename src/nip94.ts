/** NIP-94 file metadata (kind 1063) event templates. */
import type { UnsignedEvent } from './auth.js';
import type { BlobDescriptor } from './server.js';
import { unixNow } from './util.js';

export const FILE_METADATA_KIND = 1063;

export interface FileMetadataOptions {
  /** Becomes the event content (NIP-94: a caption for the file). */
  caption?: string;
  /** Accessibility description (`alt` tag). */
  alt?: string;
  /**
   * IPFS gateway base URL, e.g. `https://ipfs.io`. When set, a NIP-94
   * `fallback` tag pointing at `<gateway>/ipfs/<cid>` is added.
   */
  ipfsGateway?: string;
  /** Extra tags appended as-is (e.g. `dim`, `blurhash`, `thumb`). */
  extraTags?: string[][];
  /** Unix seconds; defaults to now. */
  createdAt?: number;
}

/**
 * Build an unsigned kind-1063 event describing an uploaded blob.
 * Sign it with your own signer and publish it to relays.
 */
export function buildFileMetadataEvent(descriptor: BlobDescriptor, opts: FileMetadataOptions = {}): UnsignedEvent {
  const tags: string[][] = [
    ['url', descriptor.url],
    ['m', descriptor.type.toLowerCase()],
    ['x', descriptor.sha256],
    // The server stores bytes unmodified, so the original hash equals x.
    ['ox', descriptor.sha256],
    ['size', String(descriptor.size)],
  ];
  if (opts.alt) tags.push(['alt', opts.alt]);
  if (opts.ipfsGateway) {
    tags.push(['fallback', `${opts.ipfsGateway.replace(/\/+$/, '')}/ipfs/${descriptor.cid}`]);
  }
  if (opts.extraTags) tags.push(...opts.extraTags.map((t) => [...t]));
  return {
    kind: FILE_METADATA_KIND,
    created_at: opts.createdAt ?? unixNow(),
    tags,
    content: opts.caption ?? '',
  };
}

import { beforeAll, describe, expect, it } from 'vitest';
import { BlobClientError, MemoryIndex, MemoryStorage, buildFileMetadataEvent, createBlobClient, createBlobServer, parseAuthHeader } from '../src/index.js';
import { bytes, makeKey, sha256Hex, type TestKey } from './helpers.js';

const BASE = 'https://blobs.example.com';
let alice: TestKey;
let bob: TestKey;

beforeAll(async () => {
  alice = await makeKey();
  bob = await makeKey();
});

describe('client <-> server round trip', () => {
  it('uploads, gets, lists and deletes using the handler as fetch', async () => {
    const handler = createBlobServer({ storage: new MemoryStorage(), index: new MemoryIndex(), publicUrl: BASE });
    const seen: Request[] = [];
    const fetchVia = async (req: Request) => {
      seen.push(req.clone());
      return handler(req);
    };
    const client = createBlobClient({ serverUrl: BASE, signer: alice.sign, fetch: fetchVia });
    const data = bytes('round trip');
    const sha = await sha256Hex(data);

    const desc = await client.upload(data, { type: 'text/plain' });
    expect(desc).toMatchObject({ sha256: sha, size: data.length, type: 'text/plain', url: `${BASE}/${sha}.txt` });

    // the token is URL-safe base64, scoped to this server and blob, expiring in 60 s
    const event = parseAuthHeader(seen[0]!.headers.get('authorization'))!;
    expect(seen[0]!.headers.get('authorization')).not.toMatch(/[+/=]/);
    expect(event.tags).toEqual(
      expect.arrayContaining([['t', 'upload'], ['x', sha], ['server', 'blobs.example.com']]),
    );
    const exp = Number(event.tags.find((t) => t[0] === 'expiration')![1]);
    expect(exp - event.created_at).toBe(60);

    expect(await client.get(sha)).toEqual(data);
    expect(await client.get(sha, { auth: true })).toEqual(data);
    expect((await client.list(alice.pubkey)).map((d) => d.sha256)).toEqual([sha]);

    const bobClient = createBlobClient({ serverUrl: BASE, signer: bob.sign, fetch: fetchVia });
    await expect(bobClient.delete(sha)).rejects.toMatchObject({ status: 403 });

    await client.delete(sha);
    expect(await client.get(sha)).toBeNull();
    await expect(client.delete(sha)).rejects.toBeInstanceOf(BlobClientError);
  });

  it('surfaces server errors with status and reason', async () => {
    const handler = createBlobServer({ storage: new MemoryStorage(), index: new MemoryIndex(), publicUrl: BASE, maxBytes: 3 });
    const client = createBlobClient({ serverUrl: BASE, signer: alice.sign, fetch: handler });
    await expect(client.upload(bytes('too big'))).rejects.toMatchObject({ status: 413, reason: 'blob exceeds 3 bytes' });
    await expect(client.get('nope')).rejects.toThrow(TypeError);
  });
});

describe('NIP-94', () => {
  it('builds a kind 1063 template with standard tags', () => {
    const desc = { url: `${BASE}/${'a'.repeat(64)}.png`, sha256: 'a'.repeat(64), size: 42, type: 'image/PNG', uploaded: 1, cid: 'bafyexample' };
    const ev = buildFileMetadataEvent(desc, { caption: 'a cat', alt: 'a grey cat', ipfsGateway: 'https://ipfs.io/', extraTags: [['dim', '10x10']], createdAt: 5 });
    expect(ev).toEqual({
      kind: 1063,
      created_at: 5,
      content: 'a cat',
      tags: [
        ['url', desc.url],
        ['m', 'image/png'],
        ['x', desc.sha256],
        ['ox', desc.sha256],
        ['size', '42'],
        ['alt', 'a grey cat'],
        ['fallback', 'https://ipfs.io/ipfs/bafyexample'],
        ['dim', '10x10'],
      ],
    });
  });
});

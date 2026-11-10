# nostr-ipfs-file-store

Nostr-authenticated blob storage backed by IPFS, as a small TypeScript library.

It gives you a [Blossom](https://github.com/hzrd149/blossom) server (BUD-01/02) as a standard
`(Request) => Promise<Response>` handler, a matching client, verification for Blossom and
[NIP-98](https://github.com/nostr-protocol/nips/blob/master/98.md) auth headers, an IPFS Kubo storage
backend, and a helper for [NIP-94](https://github.com/nostr-protocol/nips/blob/master/94.md) file
metadata events.

It only uses standard web APIs (`fetch`, `Request`/`Response`, WebCrypto), so the same code runs on
Node 20+, Cloudflare Workers, Deno and Bun. The library never sees a private key: the client signs
through a function you pass in.

## Install

```sh
npm install nostr-ipfs-file-store
```

ESM only. The single runtime dependency is `nostr-crypto-utils` (signature verification).

## Server

`createBlobServer` returns a fetch handler. You give it somewhere to put bytes (`BlobStorage`) and
somewhere to keep records (`BlobIndex`).

Routes:

| Route | Auth |
| --- | --- |
| `GET` / `HEAD /<sha256>[.ext]` | public, or a `get` token with `requireAuthForGet` |
| `PUT /upload` | Blossom `upload` token **or** NIP-98 (with `payload` tag) |
| `GET /list/<pubkey>?cursor=&limit=` | public, or a `list` token with `requireAuthForGet` |
| `DELETE /<sha256>` | Blossom `delete` token from an owner |
| `OPTIONS *` | CORS preflight |

Options:

```ts
createBlobServer({
  storage,                 // BlobStorage
  index,                   // BlobIndex
  publicUrl,               // base URL clients use, e.g. 'https://cdn.example.com'
  maxBytes,                // default 25 MiB, enforced while the body streams in
  allowedTypes,            // e.g. ['image/*', 'video/mp4']; default any
  isAllowed,               // (pubkey) => boolean | Promise<boolean>, upload allowlist
  requireAuthForGet,       // default false
  now,                     // () => unix seconds, for tests
  onError,                 // (err) => void, called before a 500
});
```

Uploads answer `201` with a blob descriptor (`200` if the blob already existed; the uploader is
added as an owner):

```json
{ "url": "https://cdn.example.com/<sha256>.png", "sha256": "…", "size": 1234,
  "type": "image/png", "uploaded": 1762800000, "cid": "bafkrei…" }
```

The server hashes the bytes it actually received and requires the auth event to cover that hash
(a Blossom `x` tag or the NIP-98 `payload` tag). If the client sends `X-SHA-256`, a mismatch with
the body is a `409`. `DELETE` removes the caller as an owner; the content is unpinned and the record
dropped when the last owner leaves.

Errors are JSON (`{"message": "…"}`) with the same text in an `X-Reason` header: `400` malformed,
`401` auth missing or invalid, `403` not allowed / not an owner, `404`, `409`, `413` too large,
`415` type not allowed.

Blobs are served with their stored type, `X-Content-Type-Options: nosniff` and
`Content-Security-Policy: default-src 'none'; sandbox`. HTML, SVG, XML and script types are also sent
as `Content-Disposition: attachment`, so an uploaded page cannot run on your blob origin. Range
requests are not supported yet.

`publicUrl` may include a path (`https://example.com/blossom`); routes are then served under it.
NIP-98 `u` tags are matched against `publicUrl` plus the request path, so the check still works
behind a reverse proxy.

### Node

Node's `http` module does not speak `Request`/`Response`, so adapt it:

```js
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { createBlobServer, KuboStorage, MemoryIndex } from 'nostr-ipfs-file-store';

const publicUrl = 'http://localhost:3000';
const handle = createBlobServer({
  storage: new KuboStorage({ apiUrl: 'http://127.0.0.1:5001' }),
  index: new MemoryIndex(), // in-memory: use your own BlobIndex in production
  publicUrl,
});

createServer(async (req, res) => {
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const response = await handle(
    new Request(new URL(req.url, publicUrl), {
      method: req.method,
      headers: req.headers,
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: 'half',
    }),
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body).pipe(res);
  else res.end();
}).listen(3000);
```

### Cloudflare Workers

```js
import { createBlobServer, KuboStorage, MemoryIndex } from 'nostr-ipfs-file-store';

let handle;

export default {
  async fetch(request, env) {
    handle ??= createBlobServer({
      storage: new KuboStorage({
        apiUrl: env.KUBO_API_URL,
        headers: { Authorization: `Bearer ${env.KUBO_API_TOKEN}` },
      }),
      index: new MemoryIndex(), // per-isolate only: back a BlobIndex with KV, D1 or Postgres
      publicUrl: env.PUBLIC_URL,
    });
    return handle(request);
  },
};
```

## Client

```js
import { createBlobClient } from 'nostr-ipfs-file-store';

const client = createBlobClient({
  serverUrl: 'http://localhost:3000',
  // Any function that signs an event template: a NIP-07 extension
  // (event) => window.nostr.signEvent(event), a NIP-46 bunker, or a local key.
  signer,
});

const blob = await client.upload(new TextEncoder().encode('hello'), { type: 'text/plain' });
const bytes = await client.get(blob.sha256);        // Uint8Array, or null on 404
const mine = await client.list(pubkey);             // your hex pubkey; newest first
await client.delete(blob.sha256);
```

The client builds kind-24242 tokens with `t`, `x`, `expiration` (60 s by default, `expiresIn` to
change) and a `server` tag naming the server's host, so a token cannot be replayed against another
server. Failures throw `BlobClientError` with `status` and `reason`. Pass `fetch` to route requests
elsewhere; passing a `createBlobServer` handler works, which is handy in tests.

A local-key signer for scripts and tests, using `nostr-crypto-utils`:

```js
import { finalizeEvent } from 'nostr-crypto-utils';

const signer = (event) => finalizeEvent(event, secretKeyHex); // load the key from your secret store
```

## Storage and index

```ts
interface BlobStorage {
  put(bytes: Uint8Array, meta: { type: string }): Promise<{ cid: string }>;
  get(cid: string): Promise<ReadableStream<Uint8Array> | Uint8Array | null>;
  remove(cid: string): Promise<void>;
}

interface BlobIndex {
  get(sha256: string): Promise<BlobRecord | null>;
  put(record: BlobRecord): Promise<void>;
  addOwner(sha256: string, pubkey: string): Promise<void>;
  removeOwner(sha256: string, pubkey: string): Promise<number>; // owners left
  listByOwner(pubkey: string, opts?: { cursor?: string; limit?: number }): Promise<BlobRecord[]>;
  delete(sha256: string): Promise<void>;
}
// BlobRecord = { sha256, cid, size, type, uploaded, owners: string[] }
```

- `KuboStorage({ apiUrl, fetch?, pin = true, headers?, timeoutMs = 30000 })` talks to a Kubo node's
  RPC API: `add?cid-version=1&pin=…` (multipart), `cat`, `pin/rm`. The RPC API is an admin API; keep
  it on a private network or behind an auth proxy (`headers` is there for that).
- `MemoryStorage` keeps bytes in memory. Its ids look like `mem:<sha256>` and are **not** IPFS CIDs.
- `MemoryIndex` is the reference `BlobIndex`. Bring your own for anything persistent.

## Auth

Both schemes use `Authorization: Nostr <base64 event>`. Standard and URL-safe base64 are accepted.

```js
import { verifyBlossomAuth, verifyNip98Auth } from 'nostr-ipfs-file-store';

const a = await verifyBlossomAuth(header, { verb: 'delete', sha256 });
const b = await verifyNip98Auth(header, { url: 'https://api.example.com/thing', method: 'POST', payloadSha256 });
if (a.ok) a.pubkey; else a.status, a.reason; // never throws on bad input
```

Every check recomputes the event id and verifies the Schnorr signature; ids, pubkeys and signatures
must be lowercase hex of the right length.

- **Blossom (kind 24242):** `created_at` not in the future (60 s skew), an `expiration` tag in the
  future, a single `t` tag equal to the verb, `server` tags (if any) naming this server, and for
  `upload`/`delete` an `x` tag equal to the blob hash.
- **NIP-98 (kind 27235):** `created_at` within 60 s of now (`maxAgeSeconds`), `u` equal to the
  absolute request URL, `method` equal to the HTTP method, and a `payload` tag equal to the body's
  sha256 when the request has a body.

## NIP-94

```js
import { buildFileMetadataEvent } from 'nostr-ipfs-file-store';

const template = buildFileMetadataEvent(blob, {
  caption: 'Sunset over the harbour',
  alt: 'Orange sky above moored boats',
  ipfsGateway: 'https://ipfs.io', // adds a `fallback` tag: https://ipfs.io/ipfs/<cid>
});
const event = await signer(template); // kind 1063, ready to publish to relays
```

Tags: `url`, `m`, `x`, `ox`, `size`, plus `alt`, `fallback` and any `extraTags` you pass.

## Upgrading from 1.x

1.x was a standalone server application (Express, Redis, an embedded IPFS node) and is deprecated.
2.x is a library with a different API; nothing carries over directly. To migrate, host
`createBlobServer` in your own runtime, point `KuboStorage` at your IPFS node, and implement
`BlobIndex` on your database. Clients now speak Blossom, so any Blossom client can upload.

## License

MIT

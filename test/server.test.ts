import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryIndex, MemoryStorage, createBlobServer, type BlobDescriptor, type BlobServerOptions } from '../src/index.js';
import { NOW, blossomHeader, bytes, makeKey, nip98Header, sha256Hex, type TestKey } from './helpers.js';

const BASE = 'https://blobs.example.com';
let alice: TestKey;
let bob: TestKey;
let storage: MemoryStorage;
let index: MemoryIndex;
let handle: (req: Request) => Promise<Response>;

function server(extra: Partial<BlobServerOptions> = {}) {
  return createBlobServer({ storage, index, publicUrl: BASE, now: () => NOW, ...extra });
}

beforeEach(async () => {
  alice ??= await makeKey();
  bob ??= await makeKey();
  storage = new MemoryStorage();
  index = new MemoryIndex();
  handle = server();
});

async function put(key: TestKey, body: Uint8Array<ArrayBuffer>, type = 'text/plain', h = handle) {
  const sha = await sha256Hex(body);
  return h(
    new Request(`${BASE}/upload`, {
      method: 'PUT',
      headers: { Authorization: await blossomHeader(key, { verb: 'upload', x: sha }), 'Content-Type': type },
      body,
    }),
  );
}

describe('blob server', () => {
  it('upload -> get -> head -> list -> delete end to end', async () => {
    const body = bytes('hello blossom');
    const sha = await sha256Hex(body);
    const res = await put(alice, body);
    expect(res.status).toBe(201);
    const desc = (await res.json()) as BlobDescriptor;
    expect(desc).toEqual({ url: `${BASE}/${sha}.txt`, sha256: sha, size: body.length, type: 'text/plain', uploaded: NOW, cid: `mem:${sha}` });

    const got = await handle(new Request(`${BASE}/${sha}.png`));
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('text/plain');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    expect(got.headers.get('access-control-allow-origin')).toBe('*');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(body);

    const head = await handle(new Request(`${BASE}/${sha}`, { method: 'HEAD' }));
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(String(body.length));
    expect(head.body).toBeNull();

    const list = await handle(new Request(`${BASE}/list/${alice.pubkey}`));
    expect(await list.json()).toEqual([desc]);

    const del = await handle(
      new Request(`${BASE}/${sha}`, { method: 'DELETE', headers: { Authorization: await blossomHeader(alice, { verb: 'delete', x: sha }) } }),
    );
    expect(del.status).toBe(204);
    expect((await handle(new Request(`${BASE}/${sha}`))).status).toBe(404);
    expect(storage.size).toBe(0);
  });

  it('accepts NIP-98 auth for uploads and requires the payload tag', async () => {
    const body = bytes('nip98 body');
    const sha = await sha256Hex(body);
    const ok = await handle(
      new Request(`${BASE}/upload`, {
        method: 'PUT',
        headers: { Authorization: await nip98Header(alice, { url: `${BASE}/upload`, method: 'PUT', payload: sha }) },
        body,
      }),
    );
    expect(ok.status).toBe(201);
    const noPayload = await handle(
      new Request(`${BASE}/upload`, {
        method: 'PUT',
        headers: { Authorization: await nip98Header(bob, { url: `${BASE}/upload`, method: 'PUT' }) },
        body,
      }),
    );
    expect(noPayload.status).toBe(401);
    expect(noPayload.headers.get('x-reason')).toMatch(/payload/);
    const wrongPayload = await handle(
      new Request(`${BASE}/upload`, {
        method: 'PUT',
        headers: { Authorization: await nip98Header(bob, { url: `${BASE}/upload`, method: 'PUT', payload: await sha256Hex(bytes('x')) }) },
        body,
      }),
    );
    expect(wrongPayload.status).toBe(401);
  });

  it('rejects an upload whose bytes do not match the x tag', async () => {
    const res = await handle(
      new Request(`${BASE}/upload`, {
        method: 'PUT',
        headers: { Authorization: await blossomHeader(alice, { verb: 'upload', x: await sha256Hex(bytes('a')) }) },
        body: bytes('b'),
      }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('x-reason')).toBe('auth event does not cover this blob');
    expect(await res.json()).toEqual({ message: 'auth event does not cover this blob' });
    expect(storage.size).toBe(0);
  });

  it('checks X-SHA-256 (400 malformed, 409 mismatch)', async () => {
    const body = bytes('declared');
    const sha = await sha256Hex(body);
    const auth = await blossomHeader(alice, { verb: 'upload', x: sha });
    const bad = await handle(new Request(`${BASE}/upload`, { method: 'PUT', headers: { Authorization: auth, 'X-SHA-256': 'nope' }, body }));
    expect(bad.status).toBe(400);
    const other = await sha256Hex(bytes('other'));
    const auth2 = await blossomHeader(alice, { verb: 'upload', x: [sha, other] });
    const mismatch = await handle(new Request(`${BASE}/upload`, { method: 'PUT', headers: { Authorization: auth2, 'X-SHA-256': other }, body }));
    expect(mismatch.status).toBe(409);
  });

  it('enforces maxBytes on a stream without Content-Length', async () => {
    const h = server({ maxBytes: 10 });
    const chunk = bytes('123456');
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        if (pulled > 100) c.close();
        else c.enqueue(chunk);
      },
    });
    const req = new Request(`${BASE}/upload`, {
      method: 'PUT',
      headers: { Authorization: await blossomHeader(alice, { verb: 'upload', x: 'a'.repeat(64) }) },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect(req.headers.get('content-length')).toBeNull();
    const res = await h(req);
    expect(res.status).toBe(413);
    expect(pulled).toBeLessThan(10); // stopped early, did not drain the stream
  });

  it('rejects an oversized Content-Length before reading', async () => {
    const h = server({ maxBytes: 4 });
    const res = await put(alice, bytes('too long'), 'text/plain', h);
    expect(res.status).toBe(413);
  });

  it('enforces allowedTypes (415) and the isAllowed hook (403)', async () => {
    const typed = server({ allowedTypes: ['image/*'] });
    expect((await put(alice, bytes('x'), 'text/plain', typed)).status).toBe(415);
    expect((await put(alice, bytes('x'), 'image/png', typed)).status).toBe(201);
    const gated = server({ isAllowed: async (pk) => pk === alice.pubkey });
    expect((await put(bob, bytes('y'), 'text/plain', gated)).status).toBe(403);
    expect((await put(alice, bytes('y'), 'text/plain', gated)).status).toBe(201);
  });

  it('re-upload is idempotent and adds an owner', async () => {
    const body = bytes('shared');
    const sha = await sha256Hex(body);
    expect((await put(alice, body)).status).toBe(201);
    const again = await put(bob, body);
    expect(again.status).toBe(200);
    expect(((await again.json()) as BlobDescriptor).uploaded).toBe(NOW);
    expect((await index.get(sha))?.owners.sort()).toEqual([alice.pubkey, bob.pubkey].sort());
    expect(storage.size).toBe(1);

    // alice deletes: blob stays for bob
    const del = (k: TestKey) =>
      blossomHeader(k, { verb: 'delete', x: sha }).then((a) => handle(new Request(`${BASE}/${sha}`, { method: 'DELETE', headers: { Authorization: a } })));
    expect((await del(alice)).status).toBe(204);
    expect((await handle(new Request(`${BASE}/${sha}`))).status).toBe(200);
    expect((await del(bob)).status).toBe(204);
    expect((await handle(new Request(`${BASE}/${sha}`))).status).toBe(404);
  });

  it('forbids a non-owner delete and 404s an unknown blob', async () => {
    const body = bytes('mine');
    const sha = await sha256Hex(body);
    await put(alice, body);
    const res = await handle(
      new Request(`${BASE}/${sha}`, { method: 'DELETE', headers: { Authorization: await blossomHeader(bob, { verb: 'delete', x: sha }) } }),
    );
    expect(res.status).toBe(403);
    expect(storage.size).toBe(1);
    const unknown = 'b'.repeat(64);
    const missing = await handle(
      new Request(`${BASE}/${unknown}`, { method: 'DELETE', headers: { Authorization: await blossomHeader(bob, { verb: 'delete', x: unknown }) } }),
    );
    expect(missing.status).toBe(404);
    const noAuth = await handle(new Request(`${BASE}/${sha}`, { method: 'DELETE' }));
    expect(noAuth.status).toBe(401);
  });

  it('rejects path tricks', async () => {
    const body = bytes('path');
    const sha = await sha256Hex(body);
    await put(alice, body);
    const paths = [
      `/${sha.toUpperCase()}`,
      `/${sha}/`,
      `/${sha}/x`,
      `/${sha}.`,
      `/${sha}.p/ng`,
      `/${sha.slice(0, 63)}`,
      `/${sha}0`,
      `//${sha}`,
      `/x/../${sha}x`,
      `/%2e%2e/${sha}x`,
      `/${sha}%00`,
      `/list/${alice.pubkey}/`,
      `/list/${alice.pubkey.toUpperCase()}`,
      `/upload/`,
    ];
    for (const p of paths) {
      const res = await handle(new Request(`${BASE}${p}`));
      expect([404, 405], p).toContain(res.status);
      expect(res.headers.get('x-reason'), p).toBeTruthy();
    }
    // `..` is normalised by URL parsing before routing, which is fine: it still must hit a strict route.
    expect((await handle(new Request(`${BASE}/x/../${sha}`))).status).toBe(200);
  });

  it('serves active content types as attachments with a sandbox CSP', async () => {
    const body = bytes('<script>alert(1)</script>');
    const sha = await sha256Hex(body);
    await put(alice, body, 'text/html; charset=utf-8');
    const res = await handle(new Request(`${BASE}/${sha}`));
    expect(res.headers.get('content-type')).toBe('text/html');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment/);
    expect(res.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('normalises a malformed Content-Type to application/octet-stream', async () => {
    const body = bytes('weird');
    const res = await put(alice, body, 'not a type');
    expect(((await res.json()) as BlobDescriptor).type).toBe('application/octet-stream');
  });

  it('requires auth for reads when requireAuthForGet is set', async () => {
    const h = server({ requireAuthForGet: true });
    const body = bytes('private');
    const sha = await sha256Hex(body);
    await put(alice, body, 'text/plain', h);
    expect((await h(new Request(`${BASE}/${sha}`))).status).toBe(401);
    const get = await h(new Request(`${BASE}/${sha}`, { headers: { Authorization: await blossomHeader(bob, { verb: 'get' }) } }));
    expect(get.status).toBe(200);
    expect(get.headers.get('cache-control')).toMatch(/^private,/);
    const head401 = await h(new Request(`${BASE}/${sha}`, { method: 'HEAD' }));
    expect(head401.status).toBe(401);
    expect(head401.body).toBeNull();
    expect((await h(new Request(`${BASE}/list/${alice.pubkey}`))).status).toBe(401);
    const list = await h(new Request(`${BASE}/list/${alice.pubkey}`, { headers: { Authorization: await blossomHeader(alice, { verb: 'list' }) } }));
    expect(list.status).toBe(200);
  });

  it('paginates list newest first with cursor and limit', async () => {
    let t = NOW;
    const h = server({ now: () => t });
    const shas: string[] = [];
    for (let i = 0; i < 3; i++) {
      t = NOW + i;
      const body = bytes(`item ${i}`);
      shas.push(await sha256Hex(body));
      await put(alice, body, 'text/plain', h);
    }
    const page1 = (await (await h(new Request(`${BASE}/list/${alice.pubkey}?limit=2`))).json()) as BlobDescriptor[];
    expect(page1.map((d) => d.sha256)).toEqual([shas[2], shas[1]]);
    const page2 = (await (await h(new Request(`${BASE}/list/${alice.pubkey}?limit=2&cursor=${shas[1]}`))).json()) as BlobDescriptor[];
    expect(page2.map((d) => d.sha256)).toEqual([shas[0]]);
    expect((await h(new Request(`${BASE}/list/${alice.pubkey}?cursor=bad`))).status).toBe(400);
    expect((await h(new Request(`${BASE}/list/${alice.pubkey}?limit=-1`))).status).toBe(400);
  });

  it('answers CORS preflight and 405 on wrong methods', async () => {
    const pre = await handle(new Request(`${BASE}/upload`, { method: 'OPTIONS' }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(pre.headers.get('access-control-allow-methods')).toBe('GET, HEAD, PUT, DELETE');
    expect((await handle(new Request(`${BASE}/upload`))).status).toBe(405);
    expect((await handle(new Request(`${BASE}/${'c'.repeat(64)}`, { method: 'PUT', body: 'x' }))).status).toBe(405);
  });

  it('honours a base path in publicUrl and uses it for NIP-98 u matching', async () => {
    const h = createBlobServer({ storage, index, publicUrl: `${BASE}/blossom/`, now: () => NOW });
    const body = bytes('based');
    const sha = await sha256Hex(body);
    const res = await h(
      new Request(`${BASE}/blossom/upload`, {
        method: 'PUT',
        headers: { Authorization: await nip98Header(alice, { url: `${BASE}/blossom/upload`, method: 'PUT', payload: sha }) },
        body,
      }),
    );
    expect(res.status).toBe(201);
    expect(((await res.json()) as BlobDescriptor).url).toBe(`${BASE}/blossom/${sha}.bin`);
    expect((await h(new Request(`${BASE}/blossom/${sha}`))).status).toBe(200);
  });

  it('turns storage failures into a 500 and reports them to onError', async () => {
    const seen: unknown[] = [];
    const broken = { put: async () => Promise.reject(new Error('disk on fire')), get: async () => null, remove: async () => {} };
    const h = createBlobServer({ storage: broken, index, publicUrl: BASE, now: () => NOW, onError: (e) => seen.push(e) });
    const res = await put(alice, bytes('boom'), 'text/plain', h);
    expect(res.status).toBe(500);
    expect(res.headers.get('x-reason')).toBe('internal error');
    expect(seen).toHaveLength(1);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import {
  authCoversBlob,
  parseAuthHeader,
  verifyAuth,
  verifyBlossomAuth,
  verifyNip98Auth,
  type SignedEvent,
} from '../src/auth.js';
import { NOW, blossomEvent, blossomHeader, bytes, makeKey, nip98Header, sha256Hex, toHeader, type TestKey } from './helpers/nostr-keys.js';

let key: TestKey;
let sha: string;
const URL_ = 'https://blobs.example.com/upload';

beforeAll(async () => {
  key = await makeKey();
  sha = await sha256Hex(bytes('hello'));
});

const flipHex = (h: string, i: number) => h.slice(0, i) + (h[i] === '0' ? '1' : '0') + h.slice(i + 1);

describe('Blossom auth (kind 24242)', () => {
  it('accepts a valid upload token (standard and url-safe base64)', async () => {
    for (const urlSafe of [false, true]) {
      const h = await blossomHeader(key, { verb: 'upload', x: sha }, urlSafe);
      const r = await verifyBlossomAuth(h, { verb: 'upload', sha256: sha, now: NOW });
      expect(r).toMatchObject({ ok: true, pubkey: key.pubkey, scheme: 'blossom' });
    }
  });

  it('rejects a bad signature', async () => {
    const ev = await blossomEvent(key, { verb: 'upload', x: sha });
    const r = await verifyBlossomAuth(toHeader({ ...ev, sig: flipHex(ev.sig, 10) }), { verb: 'upload', sha256: sha, now: NOW });
    expect(r).toMatchObject({ ok: false, status: 401, reason: expect.stringMatching(/signature/) });
  });

  it('rejects a tampered event whose id was not recomputed', async () => {
    const ev = await blossomEvent(key, { verb: 'upload', x: sha });
    const r = await verifyBlossomAuth(toHeader({ ...ev, content: 'other' }), { verb: 'upload', sha256: sha, now: NOW });
    expect(r.ok).toBe(false);
  });

  it('rejects a tampered id (valid shape, wrong value)', async () => {
    const ev = await blossomEvent(key, { verb: 'upload', x: sha });
    const r = await verifyBlossomAuth(toHeader({ ...ev, id: flipHex(ev.id, 0) }), { verb: 'upload', sha256: sha, now: NOW });
    expect(r.ok).toBe(false);
  });

  it('rejects non-hex, uppercase and wrong-length signatures and pubkeys', async () => {
    const ev = await blossomEvent(key, { verb: 'upload', x: sha });
    const bad: Partial<SignedEvent>[] = [
      { sig: 'z'.repeat(128) },
      { sig: ev.sig.toUpperCase() },
      { sig: ev.sig.slice(0, 126) },
      { pubkey: ev.pubkey.toUpperCase() },
      { pubkey: ev.pubkey.slice(0, 62) },
    ];
    for (const patch of bad) {
      const r = await verifyBlossomAuth(toHeader({ ...ev, ...patch }), { verb: 'upload', sha256: sha, now: NOW });
      expect(r).toMatchObject({ ok: false, status: 401 });
    }
  });

  it('rejects an expired token and one without expiration', async () => {
    const expired = await blossomHeader(key, { verb: 'upload', x: sha, expiration: NOW - 1 });
    expect(await verifyBlossomAuth(expired, { verb: 'upload', sha256: sha, now: NOW })).toMatchObject({ ok: false, reason: 'auth event has expired' });
    const atNow = await blossomHeader(key, { verb: 'upload', x: sha, expiration: NOW });
    expect((await verifyBlossomAuth(atNow, { verb: 'upload', sha256: sha, now: NOW })).ok).toBe(false);
    const none = await blossomHeader(key, { verb: 'upload', x: sha, expiration: null });
    expect((await verifyBlossomAuth(none, { verb: 'upload', sha256: sha, now: NOW })).ok).toBe(false);
  });

  it('rejects created_at in the future beyond the skew', async () => {
    const h = await blossomHeader(key, { verb: 'upload', x: sha, createdAt: NOW + 3600, expiration: NOW + 7200 });
    expect(await verifyBlossomAuth(h, { verb: 'upload', sha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/future/) });
    const slight = await blossomHeader(key, { verb: 'upload', x: sha, createdAt: NOW + 30 });
    expect((await verifyBlossomAuth(slight, { verb: 'upload', sha256: sha, now: NOW })).ok).toBe(true);
  });

  it('rejects the wrong verb', async () => {
    const h = await blossomHeader(key, { verb: 'get', x: sha });
    expect(await verifyBlossomAuth(h, { verb: 'upload', sha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/t tag/) });
  });

  it('rejects an x tag that does not match, and a missing x tag', async () => {
    const other = await sha256Hex(bytes('other'));
    const h = await blossomHeader(key, { verb: 'delete', x: other });
    expect(await verifyBlossomAuth(h, { verb: 'delete', sha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/x tag/) });
    const none = await blossomHeader(key, { verb: 'upload' });
    expect((await verifyBlossomAuth(none, { verb: 'upload', now: NOW })).ok).toBe(false);
  });

  it('enforces server scoping when server tags are present', async () => {
    const h = await blossomHeader(key, { verb: 'list', server: 'other.example.com' });
    expect((await verifyBlossomAuth(h, { verb: 'list', serverDomain: 'blobs.example.com', now: NOW })).ok).toBe(false);
    const ok = await blossomHeader(key, { verb: 'list', server: 'blobs.example.com' });
    expect((await verifyBlossomAuth(ok, { verb: 'list', serverDomain: 'blobs.example.com', now: NOW })).ok).toBe(true);
  });

  it('rejects the wrong kind and garbage headers without throwing', async () => {
    const h = await blossomHeader(key, { verb: 'upload', x: sha, kind: 1 });
    expect((await verifyBlossomAuth(h, { verb: 'upload', sha256: sha, now: NOW })).ok).toBe(false);
    for (const g of [undefined, null, '', 'Bearer abc', 'Nostr', 'Nostr !!!', 'Nostr e30', `Nostr ${btoa('[1,2]')}`, `Nostr ${'A'.repeat(20000)}`]) {
      const r = await verifyBlossomAuth(g, { verb: 'upload', now: NOW });
      expect(r).toMatchObject({ ok: false, status: 401 });
    }
    expect(parseAuthHeader(`Nostr ${btoa('{"id":1}')}`)).toBeNull();
  });
});

describe('NIP-98 auth (kind 27235)', () => {
  it('accepts a valid event with matching payload', async () => {
    const h = await nip98Header(key, { url: URL_, method: 'PUT', payload: sha });
    const r = await verifyNip98Auth(h, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW });
    expect(r).toMatchObject({ ok: true, pubkey: key.pubkey, scheme: 'nip98' });
  });

  it('rejects stale and future events', async () => {
    for (const createdAt of [NOW - 61, NOW + 61]) {
      const h = await nip98Header(key, { url: URL_, method: 'PUT', payload: sha, createdAt });
      expect((await verifyNip98Auth(h, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW })).ok).toBe(false);
    }
    const h = await nip98Header(key, { url: URL_, method: 'PUT', payload: sha, createdAt: NOW - 100 });
    expect((await verifyNip98Auth(h, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW, maxAgeSeconds: 120 })).ok).toBe(true);
  });

  it('rejects the wrong u and the wrong method', async () => {
    const h = await nip98Header(key, { url: `${URL_}?x=1`, method: 'PUT', payload: sha });
    expect(await verifyNip98Auth(h, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/u tag/) });
    const m = await nip98Header(key, { url: URL_, method: 'POST', payload: sha });
    expect(await verifyNip98Auth(m, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/method/) });
  });

  it('rejects a missing or mismatched payload tag', async () => {
    const none = await nip98Header(key, { url: URL_, method: 'PUT' });
    expect(await verifyNip98Auth(none, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW })).toMatchObject({ ok: false, reason: expect.stringMatching(/payload/) });
    expect((await verifyNip98Auth(none, { url: URL_, method: 'PUT', requirePayload: true, now: NOW })).ok).toBe(false);
    const wrong = await nip98Header(key, { url: URL_, method: 'PUT', payload: await sha256Hex(bytes('x')) });
    expect((await verifyNip98Auth(wrong, { url: URL_, method: 'PUT', payloadSha256: sha, now: NOW })).ok).toBe(false);
  });

  it('rejects a bad signature', async () => {
    const ev = await key.sign({ kind: 27235, created_at: NOW, tags: [['u', URL_], ['method', 'GET']], content: '' });
    const r = await verifyNip98Auth(toHeader({ ...ev, sig: flipHex(ev.sig, 5) }), { url: URL_, method: 'GET', now: NOW });
    expect(r.ok).toBe(false);
  });
});

describe('verifyAuth / authCoversBlob', () => {
  it('dispatches on kind and checks blob coverage', async () => {
    const opts = { blossom: { verb: 'upload' as const, now: NOW }, nip98: { url: URL_, method: 'PUT', requirePayload: true, now: NOW } };
    const b = await verifyAuth(await blossomHeader(key, { verb: 'upload', x: sha }), opts);
    const n = await verifyAuth(await nip98Header(key, { url: URL_, method: 'PUT', payload: sha }), opts);
    expect(b.ok && n.ok).toBe(true);
    if (b.ok && n.ok) {
      expect(authCoversBlob(b, sha)).toBe(true);
      expect(authCoversBlob(n, sha)).toBe(true);
      expect(authCoversBlob(b, 'f'.repeat(64))).toBe(false);
    }
    const other = await verifyAuth(await blossomHeader(key, { verb: 'upload', x: sha, kind: 1 }), opts);
    expect(other).toMatchObject({ ok: false, reason: 'unsupported auth event kind' });
  });
});

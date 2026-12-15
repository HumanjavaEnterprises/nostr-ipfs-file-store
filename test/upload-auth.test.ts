import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import type { WebSocket } from 'ws';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, uploadFile, PNG, wsConnect } from './helpers/ipfs-mock.js';
import { makeKey, toHeader, sha256Hex, type TestKey } from './helpers/nostr-keys.js';
import { verifyUploadAuth, buildIsAllowed, uploadAuthMode, InvalidUploadAuthConfigError } from '../src/upload-auth.js';

delete process.env.UPLOAD_AUTH; // default: required
delete process.env.ALLOWED_ORIGINS;
delete process.env.PUBLIC_URL;
process.env.UPLOAD_RATE_LIMIT_MAX = '1000';

let base = '';
let stop: () => Promise<void>;
let alice: TestKey; // allowlisted
let mallory: TestKey; // valid signature, not allowlisted
let pngSha = '';
const PNG2 = Buffer.concat([PNG, Buffer.from('second file')]);
const now = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  alice = await makeKey();
  mallory = await makeKey();
  pngSha = await sha256Hex(PNG);
  process.env.UPLOAD_ALLOWED_PUBKEYS = alice.pubkey;
  ({ base, stop } = await startServer());
});
afterAll(async () => { delete process.env.UPLOAD_ALLOWED_PUBKEYS; await stop(); });
beforeEach(() => { uploadFile.mockClear(); });

async function blossom(key: TestKey, x: string, o: { expiration?: number; createdAt?: number } = {}) {
  const tags = [['t', 'upload'], ['expiration', String(o.expiration ?? now() + 60)], ['x', x]];
  return toHeader(await key.sign({ kind: 24242, created_at: o.createdAt ?? now(), tags, content: 'Upload' }));
}
async function nip98(key: TestKey, url: string, method: string, payload: string) {
  const tags = [['u', url], ['method', method], ['payload', payload]];
  return toHeader(await key.sign({ kind: 27235, created_at: now(), tags, content: '' }));
}
function post(body: Buffer, auth?: string) {
  const fd = new FormData();
  fd.append('file', new Blob([body], { type: 'image/png' }), 'a.png');
  return fetch(`${base}/upload`, { method: 'POST', body: fd, headers: auth ? { Authorization: auth } : {} });
}
function wsReply(ws: WebSocket, msg: object): Promise<any> {
  return new Promise((res) => {
    const on = (m: Buffer) => {
      const r = JSON.parse(m.toString());
      if (r.type === 'error' || r.data?.status === 'completed') { ws.off('message', on); res(r); }
    };
    ws.on('message', on);
    ws.send(JSON.stringify(msg));
  });
}
const flip = (h: string, i: number) => h.slice(0, i) + (h[i] === '0' ? '1' : '0') + h.slice(i + 1);

describe('HTTP POST /upload with UPLOAD_AUTH required (default)', () => {
  it('refuses an unauthenticated upload with 401 and never reaches IPFS', async () => {
    const r = await post(PNG);
    expect(r.status).toBe(401);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('accepts a Blossom event bound to the file hash', async () => {
    const r = await post(PNG, await blossom(alice, pngSha));
    expect(r.status).toBe(200);
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });
  it('accepts a NIP-98 event bound to URL, method and file hash', async () => {
    const r = await post(PNG, await nip98(alice, `${base}/upload`, 'POST', pngSha));
    expect(r.status).toBe(200);
  });
  it('refuses a wrong x hash', async () => {
    const r = await post(PNG, await blossom(alice, 'a'.repeat(64)));
    expect(r.status).toBe(401);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('refuses an event replayed with a different body', async () => {
    const auth = await blossom(alice, pngSha);
    expect((await post(PNG2, auth)).status).toBe(401);
    const n = await nip98(alice, `${base}/upload`, 'POST', pngSha);
    expect((await post(PNG2, n)).status).toBe(401);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('refuses an expired event', async () => {
    const r = await post(PNG, await blossom(alice, pngSha, { createdAt: now() - 120, expiration: now() - 1 }));
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/expired/);
  });
  it('refuses a NIP-98 event for the wrong URL or method', async () => {
    expect((await post(PNG, await nip98(alice, 'https://other.example/upload', 'POST', pngSha))).status).toBe(401);
    expect((await post(PNG, await nip98(alice, `${base}/upload`, 'PUT', pngSha))).status).toBe(401);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('refuses a bad signature', async () => {
    const ev = await alice.sign({ kind: 24242, created_at: now(), tags: [['t', 'upload'], ['expiration', String(now() + 60)], ['x', pngSha]], content: '' });
    const r = await post(PNG, toHeader({ ...ev, sig: flip(ev.sig, 7) }));
    expect(r.status).toBe(401);
    expect((await r.json()).error).toMatch(/signature/);
  });
  it('refuses a valid signature from a pubkey not on the allowlist with 403', async () => {
    const r = await post(PNG, await blossom(mallory, pngSha));
    expect(r.status).toBe(403);
    expect(uploadFile).not.toHaveBeenCalled();
  });
});

describe('WebSocket upload with UPLOAD_AUTH required', () => {
  it('refuses an unauthenticated upload, accepts a signed one, refuses wrong hash and NIP-98', async () => {
    const ws = await wsConnect(base.replace('http', 'ws'));
    const anon = await wsReply(ws, { type: 'upload', data: { fileId: 'a', file: PNG.toString('base64') } });
    expect(anon).toMatchObject({ type: 'error', data: { code: 401 } });
    const wrong = await wsReply(ws, { type: 'upload', data: { fileId: 'b', file: PNG2.toString('base64'), authorization: await blossom(alice, pngSha) } });
    expect(wrong).toMatchObject({ type: 'error', data: { code: 401 } });
    const n98 = await wsReply(ws, { type: 'upload', data: { fileId: 'c', file: PNG.toString('base64'), authorization: await nip98(alice, `${base}/upload`, 'POST', pngSha) } });
    expect(n98).toMatchObject({ type: 'error', data: { code: 401 } });
    const denied = await wsReply(ws, { type: 'upload', data: { fileId: 'd', file: PNG.toString('base64'), authorization: await blossom(mallory, pngSha) } });
    expect(denied).toMatchObject({ type: 'error', data: { code: 403 } });
    expect(uploadFile).not.toHaveBeenCalled();
    const ok = await wsReply(ws, { type: 'upload', data: { fileId: 'e', file: PNG.toString('base64'), authorization: await blossom(alice, pngSha) } });
    expect(ok.data.status).toBe('completed');
    expect(uploadFile).toHaveBeenCalledTimes(1);
    ws.close();
  });
});

describe('config and hooks', () => {
  it('reads UPLOAD_AUTH strictly', () => {
    const prev = process.env.UPLOAD_AUTH;
    try {
      delete process.env.UPLOAD_AUTH;
      expect(uploadAuthMode()).toBe('required');
      process.env.UPLOAD_AUTH = 'OFF';
      expect(uploadAuthMode()).toBe('off');
      process.env.UPLOAD_AUTH = 'false';
      expect(() => uploadAuthMode()).toThrow(InvalidUploadAuthConfigError);
    } finally {
      if (prev === undefined) delete process.env.UPLOAD_AUTH; else process.env.UPLOAD_AUTH = prev;
    }
  });
  it('rejects a malformed UPLOAD_ALLOWED_PUBKEYS entry', () => {
    const prev = process.env.UPLOAD_ALLOWED_PUBKEYS;
    process.env.UPLOAD_ALLOWED_PUBKEYS = 'npub1notvalid';
    try { expect(() => buildIsAllowed()).toThrow(InvalidUploadAuthConfigError); }
    finally { process.env.UPLOAD_ALLOWED_PUBKEYS = prev; }
  });
  it('applies an isAllowed hook', async () => {
    const prev = process.env.UPLOAD_ALLOWED_PUBKEYS;
    delete process.env.UPLOAD_ALLOWED_PUBKEYS;
    try {
      const isAllowed = buildIsAllowed(async (pk) => pk === alice.pubkey);
      const ok = await verifyUploadAuth({ header: await blossom(alice, pngSha), bytes: PNG, isAllowed });
      const no = await verifyUploadAuth({ header: await blossom(mallory, pngSha), bytes: PNG, isAllowed });
      expect(ok).toMatchObject({ ok: true, pubkey: alice.pubkey });
      expect(no).toMatchObject({ ok: false, status: 403 });
    } finally { process.env.UPLOAD_ALLOWED_PUBKEYS = prev; }
  });
  it('allows only when the hook returns exactly true, with and without the env allowlist', async () => {
    const prev = process.env.UPLOAD_ALLOWED_PUBKEYS;
    const loose = (() => 'yes') as unknown as (pk: string) => boolean;
    try {
      delete process.env.UPLOAD_ALLOWED_PUBKEYS;
      expect(await buildIsAllowed(loose)!(alice.pubkey)).toBe(false);
      expect(await buildIsAllowed(() => true)!(alice.pubkey)).toBe(true);
      process.env.UPLOAD_ALLOWED_PUBKEYS = alice.pubkey;
      expect(await buildIsAllowed(loose)!(alice.pubkey)).toBe(false);
      expect(await buildIsAllowed(() => true)!(alice.pubkey)).toBe(true);
      const r = await verifyUploadAuth({ header: await blossom(alice, pngSha), bytes: PNG, isAllowed: buildIsAllowed(loose) });
      expect(r).toMatchObject({ ok: false, status: 403 });
    } finally {
      if (prev === undefined) delete process.env.UPLOAD_ALLOWED_PUBKEYS; else process.env.UPLOAD_ALLOWED_PUBKEYS = prev;
    }
  });
});

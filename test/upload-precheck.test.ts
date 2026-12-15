import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import net from 'node:net';
import type { WebSocket } from 'ws';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, uploadFile, PNG, wsConnect } from './helpers/ipfs-mock.js';
import { makeKey, toHeader, sha256Hex, type TestKey } from './helpers/nostr-keys.js';
import { logger } from '../src/utils/logger.js';

delete process.env.UPLOAD_AUTH;
delete process.env.ALLOWED_ORIGINS;
delete process.env.PUBLIC_URL;
delete process.env.UPLOAD_ALLOWED_PUBKEYS;
process.env.TRUST_PROXY = 'loopback';
process.env.UPLOAD_RATE_LIMIT_MAX = '1000';

let base = '';
let port = 0;
let stop: () => Promise<void>;
let alice: TestKey; // allowed
let thrower: TestKey; // hook throws
let rejecter: TestKey; // hook rejects
let blocked: TestKey; // hook returns false
let pngSha = '';
const warnings: string[] = [];
const realWarn = logger.warn.bind(logger);
vi.spyOn(logger, 'warn').mockImplementation(((msg: unknown, ...rest: unknown[]) => { warnings.push(String(msg)); return realWarn(msg as string, ...rest); }) as typeof logger.warn);
const error = vi.spyOn(logger, 'error').mockImplementation(() => logger);
const now = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  [alice, thrower, rejecter, blocked] = await Promise.all([makeKey(), makeKey(), makeKey(), makeKey()]);
  pngSha = await sha256Hex(PNG);
  const { AppServer } = await import('../src/server.js');
  AppServer.getInstance({
    isAllowed: (pk) => {
      if (pk === thrower.pubkey) throw new Error('hook down');
      if (pk === rejecter.pubkey) return Promise.reject(new Error('hook down'));
      return pk !== blocked.pubkey;
    },
  });
  ({ base, stop } = await startServer());
  port = Number(new URL(base).port);
});
afterAll(async () => { delete process.env.TRUST_PROXY; delete process.env.PUBLIC_URL; await stop(); });
beforeEach(() => { uploadFile.mockClear(); error.mockClear(); delete process.env.PUBLIC_URL; });

async function blossom(key: TestKey, x: string, server?: string) {
  const tags = [['t', 'upload'], ['expiration', String(now() + 60)], ['x', x]];
  if (server) tags.push(['server', server]);
  return toHeader(await key.sign({ kind: 24242, created_at: now(), tags, content: 'Upload' }));
}
async function nip98(key: TestKey, url: string) {
  const tags = [['u', url], ['method', 'POST'], ['payload', pngSha]];
  return toHeader(await key.sign({ kind: 27235, created_at: now(), tags, content: '' }));
}
function post(auth: string, headers: Record<string, string> = {}) {
  const fd = new FormData();
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'a.png');
  return fetch(`${base}/upload`, { method: 'POST', body: fd, headers: { Authorization: auth, ...headers } });
}

/**
 * Send a multipart upload of `total` bytes over a raw socket, one chunk at a
 * time, and stop as soon as a response arrives. Returns the status line and how
 * many body bytes were written by then.
 */
function rawUpload(auth: string, total = 9 * 1024 * 1024): Promise<{ status: string; sent: number }> {
  return new Promise((resolve, reject) => {
    const boundary = 'xBOUNDARYx';
    const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`;
    const tail = `\r\n--${boundary}--\r\n`;
    const length = head.length + total + tail.length;
    const sock = net.connect(port, '127.0.0.1');
    let sent = 0;
    let reply = '';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve({ status: reply.split('\r\n')[0] ?? '', sent });
    };
    sock.on('data', (d) => { reply += d.toString('latin1'); if (reply.includes('\r\n')) finish(); });
    sock.on('error', () => finish());
    sock.on('close', finish);
    sock.on('connect', async () => {
      try {
        sock.write(`POST /upload HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nAuthorization: ${auth}\r\n` +
          `Content-Type: multipart/form-data; boundary=${boundary}\r\nContent-Length: ${length}\r\n\r\n${head}`);
        await new Promise((r) => setTimeout(r, 100));
        const chunk = Buffer.alloc(64 * 1024);
        PNG.copy(chunk);
        while (!done && sent < total) {
          const ok = sock.write(chunk);
          sent += chunk.length;
          if (!ok) await new Promise((r) => sock.once('drain', r));
          await new Promise((r) => setTimeout(r, 2));
        }
        if (!done) sock.write(tail);
      } catch (e) { reject(e); }
    });
  });
}

describe('auth checks run before the upload body is read', () => {
  it('refuses a malformed header before a large body is consumed', async () => {
    const r = await rawUpload('Nostr x');
    expect(r.status).toMatch(/^HTTP\/1\.1 401/);
    expect(r.sent).toBeLessThan(2 * 1024 * 1024);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('refuses a key the allowlist does not allow before a large body is consumed', async () => {
    const r = await rawUpload(await blossom(blocked, pngSha));
    expect(r.status).toMatch(/^HTTP\/1\.1 403/);
    expect(r.sent).toBeLessThan(2 * 1024 * 1024);
  });
  it('still checks the file hash after the body is read', async () => {
    expect((await post(await blossom(alice, 'a'.repeat(64)))).status).toBe(401);
    expect((await post(await blossom(alice, pngSha))).status).toBe(200);
  });
});

describe('one host source for Blossom and NIP-98', () => {
  it('warns once at startup that PUBLIC_URL is unset', () => {
    const hits = warnings.filter((w) => w.includes('PUBLIC_URL is not set'));
    expect(hits).toHaveLength(1);
  });
  it('without PUBLIC_URL both schemes follow the same host (TRUST_PROXY honoured)', async () => {
    const xfh = { 'X-Forwarded-Host': 'files.test' };
    expect((await post(await blossom(alice, pngSha, 'files.test'), xfh)).status).toBe(200);
    expect((await post(await nip98(alice, 'http://files.test/upload'), xfh)).status).toBe(200);
    expect((await post(await nip98(alice, `${base}/upload`), xfh)).status).toBe(401);
  });
  it('with PUBLIC_URL both schemes use it and ignore the request host', async () => {
    process.env.PUBLIC_URL = 'https://store.example.com/';
    expect((await post(await blossom(alice, pngSha, 'store.example.com'))).status).toBe(200);
    expect((await post(await nip98(alice, 'https://store.example.com/upload'))).status).toBe(200);
    expect((await post(await blossom(alice, pngSha, '127.0.0.1'))).status).toBe(401);
    expect((await post(await nip98(alice, `${base}/upload`))).status).toBe(401);
    const xfh = { 'X-Forwarded-Host': 'files.test' };
    expect((await post(await nip98(alice, 'http://files.test/upload'), xfh)).status).toBe(401);
  });
});

describe('a failing isAllowed hook', () => {
  it.each([['throws', () => thrower], ['rejects', () => rejecter]])('that %s gives HTTP 500 and is logged', async (_n, key) => {
    const r = await post(await blossom(key(), pngSha));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'upload authorization check failed' });
    expect(error).toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('gives code 500 on the WebSocket path', async () => {
    const ws: WebSocket = await wsConnect(base.replace('http', 'ws'));
    const reply = await new Promise<any>((res) => {
      ws.on('message', (m: Buffer) => { const r = JSON.parse(m.toString()); if (r.type === 'error' || r.data?.status === 'completed') res(r); });
      blossom(thrower, pngSha).then((authorization) =>
        ws.send(JSON.stringify({ type: 'upload', data: { fileId: 'a', file: PNG.toString('base64'), authorization } })));
    });
    ws.close();
    expect(reply).toMatchObject({ type: 'error', data: { code: 500, message: 'upload authorization check failed' } });
    expect(uploadFile).not.toHaveBeenCalled();
  });
});

/** Send headers declaring a large body, read the refusal, then keep writing. */
function refusedThenStream(total = 64 * 1024 * 1024): Promise<{ head: string; sent: number; closed: boolean }> {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    let head = '';
    let sent = 0;
    let closed = false;
    sock.on('data', (d) => { head += d.toString('latin1'); });
    sock.on('error', () => { closed = true; });
    sock.on('close', () => { closed = true; });
    sock.on('connect', async () => {
      sock.write(`POST /upload HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/octet-stream\r\nContent-Length: ${total}\r\n\r\n`);
      while (!head.includes('\r\n\r\n') && !closed) await new Promise((r) => setTimeout(r, 5));
      const chunk = Buffer.alloc(256 * 1024);
      const deadline = Date.now() + 3000;
      while (!closed && sent < total && Date.now() < deadline) {
        const ok = sock.write(chunk);
        sent += chunk.length;
        if (!ok) await Promise.race([new Promise((r) => sock.once('drain', r)), new Promise((r) => setTimeout(r, 200))]);
      }
      const wait = Date.now() + 2000;
      while (!closed && Date.now() < wait) await new Promise((r) => setTimeout(r, 20));
      sock.destroy();
      resolve({ head, sent, closed });
    });
  });
}

describe('a refused upload does not keep reading the request body', () => {
  it('answers with Connection close and drops the connection while the client keeps sending', async () => {
    const r = await refusedThenStream();
    expect(r.head).toMatch(/^HTTP\/1\.1 401/);
    expect(r.head.toLowerCase()).toContain('connection: close');
    expect(r.closed).toBe(true);
    expect(r.sent).toBeLessThan(64 * 1024 * 1024);
    // A normal request on a new connection still works.
    expect((await post(await blossom(alice, pngSha))).status).toBe(200);
  }, 15000);
});

describe('the WebSocket path uses the same base host as HTTP', () => {
  it('honours X-Forwarded-Host from a trusted proxy when PUBLIC_URL is unset', async () => {
    const ws: WebSocket = await wsConnect(base.replace('http', 'ws'), { 'X-Forwarded-Host': 'files.test' });
    const reply = await new Promise<any>((res) => {
      ws.on('message', (m: Buffer) => { const r = JSON.parse(m.toString()); if (r.type === 'error' || r.data?.status === 'completed') res(r); });
      blossom(alice, pngSha, 'files.test').then((authorization) =>
        ws.send(JSON.stringify({ type: 'upload', data: { fileId: 'a', file: PNG.toString('base64'), authorization } })));
    });
    ws.close();
    expect(reply.type).not.toBe('error');
    expect(uploadFile).toHaveBeenCalled();
  });
});

describe('PUBLIC_URL and NIP-98 u are compared after URL normalisation', () => {
  it('ignores host case and a default port, but not path or query differences', async () => {
    process.env.PUBLIC_URL = 'https://Store.Example.com:443/';
    expect((await post(await nip98(alice, 'https://store.example.com/upload'))).status).toBe(200);
    expect((await post(await nip98(alice, 'HTTPS://STORE.example.COM:443/upload'))).status).toBe(200);
    expect((await post(await blossom(alice, pngSha, 'store.example.com'))).status).toBe(200);
    expect((await post(await nip98(alice, 'https://store.example.com/Upload'))).status).toBe(401);
    expect((await post(await nip98(alice, 'https://store.example.com/upload?a=1'))).status).toBe(401);
    expect((await post(await nip98(alice, 'https://store.example.com/upload/'))).status).toBe(401);
    expect((await post(await nip98(alice, 'https://store.example.com:8443/upload'))).status).toBe(401);
  });
});

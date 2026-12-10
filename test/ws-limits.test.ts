import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import type { WebSocket } from 'ws';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, uploadFile, PNG, wsConnect } from './helpers/ipfs-mock.js';

// These tests cover the transport hardening; upload auth is covered in upload-auth.test.ts.
process.env.UPLOAD_AUTH = 'off';
process.env.TRUST_PROXY = 'loopback';
process.env.WS_MAX_CONNECTIONS_PER_IP = '2';
process.env.WS_MAX_CONNECTIONS = '4';
process.env.UPLOAD_RATE_LIMIT_MAX = '2';
process.env.WS_MAX_MESSAGES_PER_MINUTE = '5';
delete process.env.ALLOWED_ORIGINS;
delete process.env.RATE_LIMIT_MAX;

let base = '';
let wsUrl = '';
let stop: () => Promise<void>;
beforeAll(async () => { ({ base, stop } = await startServer()); wsUrl = base.replace('http', 'ws'); });
afterAll(async () => stop());
beforeEach(() => { uploadFile.mockClear(); });

const xff = (ip: string) => ({ 'X-Forwarded-For': ip });
async function closeAll(list: WebSocket[]) {
  await Promise.all(list.map((ws) => new Promise((r) => { ws.once('close', r); ws.close(); })));
  await new Promise((r) => setTimeout(r, 50)); // let the server run its close handlers
}
function upload(ip: string) {
  const f = new FormData();
  f.append('file', new Blob([PNG]), 'a.png');
  return fetch(`${base}/upload`, { method: 'POST', headers: xff(ip), body: f });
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

describe('WebSocket connection caps', () => {
  it('refuses the third connection from one IP with 429', async () => {
    const a = await wsConnect(wsUrl, xff('1.1.1.1'));
    const b = await wsConnect(wsUrl, xff('1.1.1.1'));
    await expect(wsConnect(wsUrl, xff('1.1.1.1'))).rejects.toThrow('HTTP 429');
    const other = await wsConnect(wsUrl, xff('1.1.1.2'));
    await closeAll([a, b, other]);
  });
  it('refuses connections over the global cap with 503', async () => {
    const list = await Promise.all(['5.0.0.1', '5.0.0.2', '5.0.0.3', '5.0.0.4'].map((ip) => wsConnect(wsUrl, xff(ip))));
    await expect(wsConnect(wsUrl, xff('5.0.0.5'))).rejects.toThrow('HTTP 503');
    await closeAll(list);
    const again = await wsConnect(wsUrl, xff('5.0.0.5'));
    await closeAll([again]);
  });
});

describe('shared upload limit (HTTP + WebSocket)', () => {
  it('counts WebSocket uploads against the same per IP budget', async () => {
    expect((await upload('2.2.2.2')).status).toBe(200);
    const ws = await wsConnect(wsUrl, xff('2.2.2.2'));
    expect((await wsReply(ws, { type: 'upload', data: { fileId: 'a', file: PNG.toString('base64') } })).data.status).toBe('completed');
    const over = await wsReply(ws, { type: 'upload', data: { fileId: 'b', file: PNG.toString('base64') } });
    expect(over.type).toBe('error');
    expect(over.data.code).toBe(429);
    expect((await upload('2.2.2.2')).status).toBe(429);
    expect(uploadFile).toHaveBeenCalledTimes(2);
    await closeAll([ws]);
  });
});

describe('TRUST_PROXY set', () => {
  it('uses X-Forwarded-For for the client IP', async () => {
    await upload('3.3.3.3');
    await upload('3.3.3.3');
    expect((await upload('3.3.3.3')).status).toBe(429);
    expect((await upload('4.4.4.4')).status).toBe(200);
  });
});

describe('WebSocket message cap', () => {
  it('closes with 1008 after WS_MAX_MESSAGES_PER_MINUTE messages', async () => {
    const ws = await wsConnect(wsUrl, xff('6.6.6.6'));
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    for (let i = 0; i < 6; i++) ws.send(JSON.stringify({ type: 'status', data: { fileId: 'x' } }));
    expect(await closed).toBe(1008);
  });
});

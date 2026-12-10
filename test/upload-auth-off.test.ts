import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, uploadFile, PNG, wsConnect } from './helpers/ipfs-mock.js';
import { logger } from '../src/utils/logger.js';

process.env.UPLOAD_AUTH = 'off';
delete process.env.ALLOWED_ORIGINS;
delete process.env.UPLOAD_ALLOWED_PUBKEYS;

const warnings: string[] = [];
logger.on('data', (info: { level: string; message: unknown }) => { if (info.level === 'warn') warnings.push(String(info.message)); });
let base = '';
let stop: () => Promise<void>;
beforeAll(async () => ({ base, stop } = await startServer()));
afterAll(async () => stop());

describe('UPLOAD_AUTH=off', () => {
  it('logs one clear warning at startup', () => {
    const hits = warnings.filter((m) => m.includes('UPLOAD_AUTH=off'));
    expect(hits).toHaveLength(1);
  });
  it('still accepts anonymous uploads over HTTP and WebSocket', async () => {
    const fd = new FormData();
    fd.append('file', new Blob([PNG]), 'a.png');
    expect((await fetch(`${base}/upload`, { method: 'POST', body: fd })).status).toBe(200);
    const ws = await wsConnect(base.replace('http', 'ws'));
    const reply = await new Promise<any>((res) => {
      ws.on('message', (m) => { const r = JSON.parse(m.toString()); if (r.type === 'error' || r.data?.status === 'completed') res(r); });
      ws.send(JSON.stringify({ type: 'upload', data: { fileId: 'a', file: PNG.toString('base64') } }));
    });
    expect(reply.data.status).toBe('completed');
    expect(uploadFile).toHaveBeenCalledTimes(2);
    ws.close();
  });
});

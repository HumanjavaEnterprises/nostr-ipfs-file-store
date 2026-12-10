import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, PNG } from './helpers/ipfs-mock.js';

// These tests cover the transport hardening; upload auth is covered in upload-auth.test.ts.
process.env.UPLOAD_AUTH = 'off';
process.env.RATE_LIMIT_MAX = '6';
delete process.env.ALLOWED_ORIGINS;
delete process.env.TRUST_PROXY;

let base = '';
let stop: () => Promise<void>;
beforeAll(async () => ({ base, stop } = await startServer()));
afterAll(async () => stop());

// Requests below share one budget of 6 for this process.
describe('ALLOWED_ORIGINS unset, under the limit', () => {
  it('allows same origin only, on processed (200) responses', async () => {
    const host = new URL(base).host;
    const same = await fetch(`${base}/status`, { headers: { Origin: `http://${host}` } });
    expect(same.status).toBe(200);
    expect(same.headers.get('access-control-allow-origin')).toBe(`http://${host}`);
    const otherScheme = await fetch(`${base}/status`, { headers: { Origin: `https://${host}` } });
    expect(otherScheme.status).toBe(200);
    expect(otherScheme.headers.get('access-control-allow-origin')).toBeNull();
    const other = await fetch(`${base}/status`, { headers: { Origin: 'https://other.example' } });
    expect(other.status).toBe(200);
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('accepts a same origin upload and an upload with no Origin', async () => {
    const host = new URL(base).host;
    const mk = () => { const f = new FormData(); f.append('file', new Blob([PNG]), 'a.png'); return f; };
    expect((await fetch(`${base}/upload`, { method: 'POST', headers: { Origin: `http://${host}` }, body: mk() })).status).toBe(200);
    expect((await fetch(`${base}/upload`, { method: 'POST', body: mk() })).status).toBe(200);
  });
});

describe('rate limit', () => {
  it('returns 429 JSON after RATE_LIMIT_MAX requests, and X-Forwarded-For is ignored without TRUST_PROXY', async () => {
    expect((await fetch(`${base}/status`)).status).toBe(200); // 6th
    const r = await fetch(`${base}/status`, { headers: { 'X-Forwarded-For': '9.9.9.9' } });
    expect(r.status).toBe(429);
    expect((await r.json()).error).toMatch(/Too many/);
  });
});

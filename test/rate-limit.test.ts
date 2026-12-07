import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer } from './helpers/ipfs-mock.js';

process.env.RATE_LIMIT_MAX = '3';
delete process.env.ALLOWED_ORIGINS;

let base = '';
let stop: () => Promise<void>;
beforeAll(async () => ({ base, stop } = await startServer()));
afterAll(async () => stop());

describe('rate limit', () => {
  it('returns 429 JSON after RATE_LIMIT_MAX requests', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await fetch(`${base}/status`)).status);
    expect(codes).toEqual([200, 200, 200, 429]);
    const r = await fetch(`${base}/status`);
    expect((await r.json()).error).toMatch(/Too many/);
  });
  it('with ALLOWED_ORIGINS unset, allows same origin only', async () => {
    const host = new URL(base).host;
    // These calls are already over the limit, but CORS headers are set before the limiter.
    const same = await fetch(`${base}/status`, { headers: { Origin: `http://${host}` } });
    expect(same.headers.get('access-control-allow-origin')).toBe(`http://${host}`);
    const other = await fetch(`${base}/status`, { headers: { Origin: 'https://other.example' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});

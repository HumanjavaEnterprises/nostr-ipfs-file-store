import { describe, it, expect } from 'vitest';

describe('main entry', () => {
  it('imports without throwing or starting a server when Redis/IPFS are not configured', async () => {
    delete process.env.REDIS_URL;
    delete process.env.IPFS_API_HOST;
    const mod = await import('../src/server.js');
    expect(typeof mod.AppServer.getInstance).toBe('function');
  });
});

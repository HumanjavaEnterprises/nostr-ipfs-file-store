import { vi } from 'vitest';

export const uploadFile = vi.fn(async (buf: Buffer) => ({ cid: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy', size: buf.length }));

export const ipfsMock = {
  IPFSService: {
    getInstance: () => ({
      uploadFile,
      getPublicGatewayUrl: async () => 'https://gateway.test',
      getStats: async () => ({}),
      getPeerCount: async () => 0,
      getPinnedFiles: async () => [],
      getFileStat: async () => null,
      addBuffer: async () => ({ cid: 'x', size: 0 }),
      pinFile: async () => undefined,
    }),
  },
};

export async function startServer(): Promise<{ base: string; stop: () => Promise<void> }> {
  const { AppServer } = await import('../../src/server.js');
  const app = AppServer.getInstance();
  await app.start(0);
  const addr = app.getHttpServer().address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { base: `http://127.0.0.1:${port}`, stop: () => app.stop() };
}

export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);

export function wsConnect(url: string, headers: Record<string, string> = {}): Promise<import('ws').WebSocket> {
  return import('ws').then(({ default: WebSocket }) => new Promise((res, rej) => {
    const ws = new WebSocket(url, { headers });
    ws.once('open', () => res(ws));
    ws.once('unexpected-response', (_req, r) => rej(new Error(`HTTP ${r.statusCode}`)));
    ws.once('error', rej);
  }));
}

export function pngOfSize(n: number): Buffer {
  const b = Buffer.alloc(n);
  PNG.copy(b);
  return b;
}

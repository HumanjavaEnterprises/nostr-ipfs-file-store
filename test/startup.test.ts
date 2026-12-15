import { describe, it, expect } from 'vitest';
import { spawn, ChildProcess } from 'child_process';
import { createServer } from 'net';
import { existsSync } from 'fs';
import { tmpdir } from 'os';

const entry = new URL('../dist/server.js', import.meta.url).pathname;

async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, () => r()));
  const port = (s.address() as { port: number }).port;
  await new Promise((r) => s.close(r));
  return port;
}

function run(port: number, extra: Record<string, string> = {}, cwd?: string): { child: ChildProcess; out: () => string; err: () => string } {
  const child = spawn(process.execPath, [entry], {
    cwd,
    env: { ...process.env, PORT: String(port), IPFS_API_PORT: '1', NODE_ENV: 'test', ...extra },
  });
  let out = '';
  let err = '';
  child.stdout!.on('data', (d) => (out += d));
  child.stderr!.on('data', (d) => (err += d));
  return { child, out: () => out, err: () => err };
}

describe.skipIf(!existsSync(entry))('startup (built server)', () => {
  it('second server on the same port exits 1 with one clear line; first stops on SIGTERM', async () => {
    const port = await freePort();
    const first = run(port);
    const deadline = Date.now() + 10000;
    while (!first.out().includes('Server started') && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(first.out()).toContain('Server started');

    const second = run(port);
    const code = await new Promise<number | null>((r) => second.child.on('exit', r));
    expect(code).toBe(1);
    expect(second.err().trim()).toBe(`nostr-ipfs-file-store: could not start server: port ${port} is already in use`);

    first.child.kill('SIGTERM');
    const firstCode = await new Promise<number | null>((r) => first.child.on('exit', r));
    expect(firstCode).toBe(0);
  }, 20000);

  it('exits 1 with one clear line for an invalid TRUST_PROXY value', async () => {
    const r = run(await freePort(), { TRUST_PROXY: 'not-an-address' });
    const code = await new Promise<number | null>((res) => r.child.on('exit', res));
    expect(code).toBe(1);
    expect(r.err().trim()).toBe('nostr-ipfs-file-store: invalid TRUST_PROXY value');
  }, 20000);

  it('exits 1 with one clear line for an invalid UPLOAD_AUTH value', async () => {
    const r = run(await freePort(), { UPLOAD_AUTH: 'maybe' });
    const code = await new Promise<number | null>((res) => r.child.on('exit', res));
    expect(code).toBe(1);
    expect(r.err().trim()).toBe('nostr-ipfs-file-store: UPLOAD_AUTH must be "required" or "off"');
  }, 20000);

  it.each(['ftp://files.example.com', 'files.example.com', 'not a url'])('exits 1 with one clear line for PUBLIC_URL %s', async (v) => {
    const r = run(await freePort(), { PUBLIC_URL: v });
    const code = await new Promise<number | null>((res) => r.child.on('exit', res));
    expect(code).toBe(1);
    expect(r.err().trim()).toBe('nostr-ipfs-file-store: PUBLIC_URL must be an http(s) URL');
  }, 20000);

  it('serves the bundled page wherever it is started from, under a CSP with no inline scripts', async () => {
    const port = await freePort();
    const r = run(port, {}, tmpdir());
    const deadline = Date.now() + 10000;
    while (!r.out().includes('Server started') && Date.now() < deadline) {
      await new Promise((res) => setTimeout(res, 50));
    }
    const res = await fetch(`http://127.0.0.1:${port}/`);
    const body = await res.text();
    const csp = res.headers.get('content-security-policy') || '';
    const pageCss = await fetch(`http://127.0.0.1:${port}/css/page.css`);
    const appJs = await (await fetch(`http://127.0.0.1:${port}/js/app.js`)).text();
    const uploadJs = await fetch(`http://127.0.0.1:${port}/js/upload.js`);
    r.child.kill('SIGTERM');
    await new Promise((res2) => r.child.on('exit', res2));
    expect(res.status).toBe(200);
    expect(body).toContain('<html');
    expect(csp).toMatch(/script-src 'self'(;|$)/);
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('upgrade-insecure-requests');
    // The CSP allows no inline styles, so the page and its script must not use any.
    expect(pageCss.status).toBe(200);
    expect(body).not.toMatch(/<style|style="/);
    expect(appJs).not.toMatch(/style="/);
    expect(uploadJs.status).toBe(200);
    expect(body).toContain('src="/js/upload.js"');
    const js = await Promise.resolve(body.match(/src="(\/js\/[^"]+)"/g) || []);
    expect(js.length).toBeGreaterThan(0);
  }, 20000);
});

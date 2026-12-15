import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import WebSocket from 'ws';

vi.mock('../src/services/ipfs.js', async () => (await import('./helpers/ipfs-mock.js')).ipfsMock);
import { startServer, uploadFile, PNG, pngOfSize } from './helpers/ipfs-mock.js';
import { isValidCid, detectFileType, normalizeOrigin, allowedOrigins } from '../src/security.js';

// These tests cover the transport hardening; upload auth is covered in upload-auth.test.ts.
process.env.UPLOAD_AUTH = 'off';
process.env.ALLOWED_ORIGINS = 'HTTPS://Allowed.Example/, not a url';
delete process.env.RATE_LIMIT_MAX;

let base = '';
let stop: () => Promise<void>;
beforeAll(async () => ({ base, stop } = await startServer()));
afterAll(async () => stop());
beforeEach(() => { uploadFile.mockClear(); });

function form(buf: Buffer, type: string, name: string): FormData {
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type }), name);
  return fd;
}

describe('GET /ipfs/:cid', () => {
  it('accepts a CIDv0', async () => {
    const r = await fetch(`${base}/ipfs/QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn`);
    expect(r.status).toBe(200);
  });
  it('accepts a CIDv1', async () => {
    const r = await fetch(`${base}/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi`);
    expect(r.status).toBe(200);
  });
  it('rejects encoded traversal with 400 and does not echo it', async () => {
    const r = await fetch(`${base}/ipfs/..%2f..%2fetc`);
    expect(r.status).toBe(400);
    const text = await r.text();
    expect(text).not.toContain('etc');
    expect(JSON.parse(text).error).toBe('Invalid CID');
  });
  it('rejects garbage with 400', async () => {
    const r = await fetch(`${base}/ipfs/notacid123`);
    expect(r.status).toBe(400);
    expect(isValidCid('<script>')).toBe(false);
  });
});

describe('POST /upload', () => {
  it('rejects text content with 415 even when the mimetype claims image/png', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', body: form(Buffer.from('127.0.0.1 localhost\n'), 'image/png', 'hosts.png') });
    expect(r.status).toBe(415);
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('passes real PNG content through to the IPFS layer', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', body: form(PNG, 'application/octet-stream', 'a.png') });
    expect(r.status).toBe(200);
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(detectFileType(PNG)).toBe('image/png');
  });
});

describe('WebSocket upload', () => {
  it('rejects disallowed content and accepts PNG content', async () => {
    const ws = new WebSocket(base.replace('http', 'ws'));
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    const replies: any[] = [];
    ws.on('message', (m) => replies.push(JSON.parse(m.toString())));
    ws.send(JSON.stringify({ type: 'upload', data: { fileId: 'a', file: Buffer.from('#!/bin/sh').toString('base64') } }));
    ws.send(JSON.stringify({ type: 'upload', data: { fileId: 'b', file: PNG.toString('base64') } }));
    await vi.waitFor(() => expect(replies.some((r) => r.data?.status === 'completed')).toBe(true));
    expect(replies[0].data.code).toBe(415);
    expect(uploadFile).toHaveBeenCalledTimes(1);
    ws.close();
  });
  it('refuses a handshake from a disallowed origin', async () => {
    const ws = new WebSocket(base.replace('http', 'ws'), { origin: 'https://evil.example' });
    await expect(new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); })).rejects.toThrow();
  });
});

describe('CORS and headers', () => {
  it('sends no ACAO header to a disallowed origin', async () => {
    const r = await fetch(`${base}/status`, { headers: { Origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('sends ACAO to an allowed origin', async () => {
    const r = await fetch(`${base}/status`, { headers: { Origin: 'https://allowed.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBe('https://allowed.example');
  });
  it('sets helmet headers', async () => {
    const r = await fetch(`${base}/status`);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(r.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
});

describe('allowlist normalisation', () => {
  it('normalises entries and drops invalid ones', () => {
    expect(allowedOrigins()).toEqual(['https://allowed.example']);
    expect(normalizeOrigin('https://allowed.example/')).toBe('https://allowed.example');
    expect(normalizeOrigin('nope')).toBeNull();
  });
  it('matches a request Origin that differs only in case', async () => {
    const r = await fetch(`${base}/status`, { headers: { Origin: 'https://ALLOWED.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBe('https://ALLOWED.example');
  });
});

describe('cross origin POST /upload', () => {
  it('gets 403 for a disallowed Origin and never reaches IPFS', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: form(PNG, 'image/png', 'a.png') });
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe('Origin not allowed');
    expect(uploadFile).not.toHaveBeenCalled();
  });
  it('works for an allowed Origin', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', headers: { Origin: 'https://allowed.example' }, body: form(PNG, 'image/png', 'a.png') });
    expect(r.status).toBe(200);
  });
});

describe('10 MB limit', () => {
  it('accepts exactly 10 MB', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', body: form(pngOfSize(10 * 1024 * 1024), 'image/png', 'big.png') });
    expect(r.status).toBe(200);
  });
  it('answers 413 JSON for 10 MB + 1 byte', async () => {
    const r = await fetch(`${base}/upload`, { method: 'POST', body: form(pngOfSize(10 * 1024 * 1024 + 1), 'image/png', 'big.png') });
    expect(r.status).toBe(413);
    expect((await r.json()).error).toMatch(/too large/);
    expect(uploadFile).not.toHaveBeenCalled();
  });
});

describe('WebSocket maxPayload', () => {
  it('closes with 1009 when a message is larger than maxPayload', async () => {
    const ws = new WebSocket(base.replace('http', 'ws'));
    await new Promise((res) => ws.once('open', res));
    const closed = new Promise<number>((res) => ws.once('close', (code) => res(code)));
    ws.on('error', () => {});
    ws.send('x'.repeat(Math.ceil((10 * 1024 * 1024 * 4) / 3) + 64 * 1024 + 1));
    expect(await closed).toBe(1009);
    expect(uploadFile).not.toHaveBeenCalled();
  });
});

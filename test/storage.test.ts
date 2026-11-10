import { describe, expect, it } from 'vitest';
import { KuboError, KuboStorage, MemoryIndex, MemoryStorage } from '../src/index.js';
import { bytes } from './helpers.js';

const CID = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

function fakeFetch(respond: (req: Request) => Response | Promise<Response>) {
  const calls: Request[] = [];
  const fn = async (req: Request) => {
    calls.push(req.clone());
    return respond(req);
  };
  return { fn, calls };
}

describe('KuboStorage', () => {
  it('adds via multipart POST /api/v0/add with cid-version=1 and pin', async () => {
    const { fn, calls } = fakeFetch(() => new Response(`{"Name":"blob","Hash":"${CID}","Size":"13"}\n`));
    const s = new KuboStorage({ apiUrl: 'http://kubo:5001/', fetch: fn, headers: { 'X-Test': '1' } });
    expect(await s.put(bytes('hello'), { type: 'text/plain' })).toEqual({ cid: CID });
    const req = calls[0]!;
    expect(req.method).toBe('POST');
    expect(req.url).toBe('http://kubo:5001/api/v0/add?cid-version=1&pin=true');
    expect(req.headers.get('x-test')).toBe('1');
    expect(req.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    const form = await req.formData();
    const file = form.get('file') as File;
    expect(file.type).toBe('text/plain');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes('hello'));
  });

  it('honours pin=false and skips pin/rm on remove', async () => {
    const { fn, calls } = fakeFetch(() => new Response(`{"Hash":"${CID}"}`));
    const s = new KuboStorage({ apiUrl: 'http://kubo:5001', fetch: fn, pin: false });
    await s.put(bytes('x'), { type: 'text/plain' });
    expect(calls[0]!.url).toContain('pin=false');
    await s.remove(CID);
    expect(calls).toHaveLength(1);
  });

  it('cats via POST /api/v0/cat and returns a stream', async () => {
    const { fn, calls } = fakeFetch(() => new Response(bytes('content')));
    const s = new KuboStorage({ apiUrl: 'http://kubo:5001', fetch: fn });
    const body = await s.get(CID);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe(`http://kubo:5001/api/v0/cat?arg=${CID}`);
    expect(await new Response(body).text()).toBe('content');
  });

  it('unpins via POST /api/v0/pin/rm and tolerates "not pinned"', async () => {
    const { fn, calls } = fakeFetch(() => new Response(JSON.stringify({ Message: 'not pinned or pinned indirectly', Code: 0 }), { status: 500 }));
    const s = new KuboStorage({ apiUrl: 'http://kubo:5001', fetch: fn });
    await expect(s.remove(CID)).resolves.toBeUndefined();
    expect(calls[0]!.url).toBe(`http://kubo:5001/api/v0/pin/rm?arg=${CID}`);
    expect(calls[0]!.method).toBe('POST');
  });

  it('throws KuboError on non-ok responses and bad add output', async () => {
    const failing = new KuboStorage({
      apiUrl: 'http://kubo:5001',
      fetch: async () => new Response(JSON.stringify({ Message: 'boom' }), { status: 500 }),
    });
    await expect(failing.put(bytes('x'), { type: 'text/plain' })).rejects.toThrow(KuboError);
    await expect(failing.get(CID)).rejects.toThrow(/boom/);
    await expect(failing.remove(CID)).rejects.toThrow(/boom/);
    const garbage = new KuboStorage({ apiUrl: 'http://kubo:5001', fetch: async () => new Response('{"Hash":"a&b=c"}') });
    await expect(garbage.put(bytes('x'), { type: 'text/plain' })).rejects.toThrow(/no CID/);
  });

  it('refuses CIDs that could inject query parameters', async () => {
    const { fn, calls } = fakeFetch(() => new Response('x'));
    const s = new KuboStorage({ apiUrl: 'http://kubo:5001', fetch: fn });
    expect(await s.get(`${CID}&arg=other`)).toBeNull();
    await s.remove('../x');
    expect(calls).toHaveLength(0);
  });

  it('times out an add through the abort signal', async () => {
    const s = new KuboStorage({
      apiUrl: 'http://kubo:5001',
      timeoutMs: 20,
      fetch: (req) =>
        new Promise((_, reject) => req.signal.addEventListener('abort', () => reject(req.signal.reason))),
    });
    await expect(s.put(bytes('x'), { type: 'text/plain' })).rejects.toThrow();
  });
});

describe('MemoryStorage / MemoryIndex', () => {
  it('round-trips bytes with a fake mem: id', async () => {
    const s = new MemoryStorage();
    const { cid } = await s.put(bytes('abc'));
    expect(cid).toMatch(/^mem:[0-9a-f]{64}$/);
    expect(await s.get(cid)).toEqual(bytes('abc'));
    await s.remove(cid);
    expect(await s.get(cid)).toBeNull();
  });

  it('tracks owners and returns copies', async () => {
    const i = new MemoryIndex();
    const sha = 'a'.repeat(64);
    await i.put({ sha256: sha, cid: 'c', size: 1, type: 'text/plain', uploaded: 1, owners: ['p1', 'p1'] });
    await i.addOwner(sha, 'p2');
    const r = await i.get(sha);
    expect(r?.owners).toEqual(['p1', 'p2']);
    r!.owners.push('mutated');
    expect((await i.get(sha))?.owners).toEqual(['p1', 'p2']);
    expect(await i.removeOwner(sha, 'p1')).toBe(1);
    expect(await i.listByOwner('p1')).toEqual([]);
    expect((await i.listByOwner('p2')).map((x) => x.sha256)).toEqual([sha]);
  });
});

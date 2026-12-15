import { finalizeEvent, generateKeyPair } from 'nostr-crypto-utils';
import type { SignedEvent, UnsignedEvent } from '../../src/auth.js';
import { encodeBase64, sha256Hex } from '../../src/util.js';

/** A throwaway key pair generated at runtime; never persisted. */
export interface TestKey {
  pubkey: string;
  sign: (event: UnsignedEvent) => Promise<SignedEvent>;
}

export async function makeKey(): Promise<TestKey> {
  const kp = await generateKeyPair();
  const secret = kp.privateKey;
  return {
    pubkey: kp.publicKey.hex,
    sign: async (event) => (await finalizeEvent(event, secret)) as SignedEvent,
  };
}

export const NOW = 1_800_000_000;

export function toHeader(event: unknown, urlSafe = false): string {
  return `Nostr ${encodeBase64(new TextEncoder().encode(JSON.stringify(event)), urlSafe)}`;
}

export interface BlossomEventOpts {
  verb: string;
  x?: string | string[];
  expiration?: number | null;
  createdAt?: number;
  server?: string;
  kind?: number;
}

export function blossomEvent(key: TestKey, o: BlossomEventOpts): Promise<SignedEvent> {
  const tags: string[][] = [['t', o.verb]];
  if (o.expiration !== null) tags.push(['expiration', String(o.expiration ?? NOW + 60)]);
  for (const x of [o.x ?? []].flat()) tags.push(['x', x]);
  if (o.server) tags.push(['server', o.server]);
  return key.sign({ kind: o.kind ?? 24242, created_at: o.createdAt ?? NOW, tags, content: 'test' });
}

export async function blossomHeader(key: TestKey, o: BlossomEventOpts, urlSafe = false): Promise<string> {
  return toHeader(await blossomEvent(key, o), urlSafe);
}

export interface Nip98EventOpts {
  url: string;
  method: string;
  payload?: string;
  createdAt?: number;
}

export async function nip98Header(key: TestKey, o: Nip98EventOpts): Promise<string> {
  const tags: string[][] = [
    ['u', o.url],
    ['method', o.method],
  ];
  if (o.payload) tags.push(['payload', o.payload]);
  return toHeader(await key.sign({ kind: 27235, created_at: o.createdAt ?? NOW, tags, content: '' }));
}

export const bytes = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);
export { sha256Hex };

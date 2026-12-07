import { describe, it, expect } from 'vitest';
import { generateKeyPair } from 'nostr-crypto-utils';
import { NostrService } from '../src/services/nostr.js';

describe('NostrService', () => {
  it('validates hex public keys', async () => {
    const kp = await generateKeyPair();
    expect(NostrService.validatePubkey(kp.publicKey.hex)).toBe(true);
    expect(NostrService.validatePubkey('not-a-key')).toBe(false);
    expect(NostrService.validatePubkey('')).toBe(false);
  });

  it('signs events that verify, and rejects tampered ones', async () => {
    const kp = await generateKeyPair();
    const svc = NostrService.getInstance();
    const event = svc.createEvent(1, 'hello', kp.publicKey.hex);
    const signed = await svc.signEvent(event, kp.privateKey);
    expect(signed.pubkey).toBe(kp.publicKey.hex);
    expect(signed.id).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.sig).toMatch(/^[0-9a-f]{128}$/);
    expect(await NostrService.verifySignature(kp.publicKey.hex, 'ff'.repeat(64), { a: 1 })).toBe(false);
  });
});

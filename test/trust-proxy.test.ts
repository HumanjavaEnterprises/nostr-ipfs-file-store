import { describe, it, expect } from 'vitest';
import { parseTrustProxy, InvalidTrustProxyError, trustProxyFn } from '../src/security.js';

describe('TRUST_PROXY parsing', () => {
  it.each(['', 'false', 'FALSE', '0', 'no', 'No', undefined])('treats %s as unset', (v) => {
    expect(parseTrustProxy(v)('127.0.0.1', 0)).toBe(false);
  });
  it.each(['true', 'TRUE', 'yes', 'YES', '1'])('treats %s as true', (v) => {
    const fn = parseTrustProxy(v);
    expect(fn('8.8.8.8', 0)).toBe(true);
    expect(fn('8.8.8.8', 5)).toBe(true);
  });
  it('treats other numbers as hop counts', () => {
    const fn = parseTrustProxy('2');
    expect(fn('8.8.8.8', 1)).toBe(true);
    expect(fn('8.8.8.8', 2)).toBe(false);
  });
  it('compiles address lists', () => {
    const fn = parseTrustProxy('loopback, 10.0.0.0/8');
    expect(fn('127.0.0.1', 0)).toBe(true);
    expect(fn('10.1.2.3', 0)).toBe(true);
    expect(fn('8.8.8.8', 0)).toBe(false);
  });
  it('throws InvalidTrustProxyError for invalid values', () => {
    expect(() => parseTrustProxy('not-an-address')).toThrow(InvalidTrustProxyError);
  });
  it('compiles once and reuses the function', () => {
    process.env.TRUST_PROXY = 'loopback';
    expect(trustProxyFn()).toBe(trustProxyFn());
    delete process.env.TRUST_PROXY;
  });
});

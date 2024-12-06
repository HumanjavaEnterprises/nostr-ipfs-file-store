import type { SignedNostrEvent } from '@humanjavaenterprises/nostr-crypto-utils/dist/types';

export interface NostrEvent {
  kind: number;
  created_at: number;
  content: string;
  tags: string[][];
  pubkey: string;
}

export interface UnsignedEvent extends NostrEvent {
  kind: number;
  pubkey: string;
  created_at: number;
  tags: string[][];
  content: string;
}

export interface Event extends NostrEvent {
  id: string;
  sig: string;
  pubkey: string;
}

export interface NostrSubscription {
  unsub: () => void;
  on: (event: string, callback: (event: any) => void) => void;
}

export interface NostrProfile {
  name?: string;
  about?: string;
  picture?: string;
  banner?: string;
  nip05?: string;
  lud06?: string;
  lud16?: string;
  website?: string;
  location?: string;
  birthday?: string;
  contact?: string;
}
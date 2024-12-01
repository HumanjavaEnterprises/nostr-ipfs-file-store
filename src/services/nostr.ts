import { getPublicKey, getEventHash, signEvent } from 'nostr-tools';

interface NostrEvent {
  kind: number;
  pubkey: string;
  created_at: number;
  tags: string[][];
  content: string;
  id?: string;
}

interface ProfileMetadata {
  picture?: string;
  [key: string]: any;
}

export class NostrService {
  private relays: string[];

  constructor() {
    this.relays = process.env.NOSTR_RELAYS ? 
      process.env.NOSTR_RELAYS.split(',') : 
      ['wss://relay.damus.io', 'wss://relay.nostr.band'];
  }

  createProfileMetadata(pubkey: string, metadata: ProfileMetadata): NostrEvent {
    const event: NostrEvent = {
      kind: 0,
      pubkey,
      created_at: Math.floor(Date.now() / 1000),
      tags: [],
      content: JSON.stringify(metadata)
    };

    return event;
  }

  createProfileImage(pubkey: string, imageUrl: string): NostrEvent {
    const metadata: ProfileMetadata = {
      picture: imageUrl
    };

    return this.createProfileMetadata(pubkey, metadata);
  }

  async verifySignature(event: NostrEvent): Promise<boolean> {
    try {
      const hash = getEventHash(event);
      return event.id === hash;
    } catch (error) {
      console.error('Error verifying signature:', error);
      return false;
    }
  }

  validateEvent(event: NostrEvent): boolean {
    if (!event.pubkey || !event.created_at || !event.kind) {
      return false;
    }
    return true;
  }
}

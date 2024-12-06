import { NostrEvent, Event } from '../types/nostr.js';
import { 
  validateKeyPair,
  verifySignature as verifyNostrSignature, 
  getEventHash,
  signEvent as signNostrEvent,
  getPublicKey
} from '@humanjavaenterprises/nostr-crypto-utils';
import { logger } from '../utils/logger.js';

export class NostrService {
  private static instance: NostrService;

  private constructor() {}

  static getInstance(): NostrService {
    if (!NostrService.instance) {
      NostrService.instance = new NostrService();
    }
    return NostrService.instance;
  }

  // Static method to validate a pubkey
  static validatePubkey(pubkey: string): boolean {
    return validateKeyPair(pubkey, '').isValid;
  }

  // Static method to verify signature
  static async verifySignature(pubkey: string, signature: string, data: any): Promise<boolean> {
    try {
      const event: NostrEvent = {
        kind: 1,
        created_at: Math.floor(Date.now() / 1000),
        content: JSON.stringify(data),
        tags: [],
        pubkey
      };

      const signedEvent: Event = {
        ...event,
        id: getEventHash(event),
        sig: signature
      };

      return verifyNostrSignature(signedEvent);
    } catch (error) {
      logger.error('Error verifying signature:', error);
      return false;
    }
  }

  // Instance method to validate a pubkey
  validatePubkey(pubkey: string): boolean {
    return NostrService.validatePubkey(pubkey);
  }

  // Create a new event
  createEvent(
    kind: number,
    content: string,
    pubkey: string,
    tags: string[][] = []
  ): NostrEvent {
    return {
      kind,
      created_at: Math.floor(Date.now() / 1000),
      content,
      tags,
      pubkey
    };
  }

  // Sign an event
  async signEvent(event: NostrEvent, privateKey: string): Promise<Event> {
    try {
      const signedEvent = await signNostrEvent(event, privateKey);
      return {
        ...signedEvent,
        pubkey: getPublicKey(privateKey)
      };
    } catch (error) {
      logger.error('Error signing event:', error);
      throw new Error('Failed to sign event');
    }
  }
}

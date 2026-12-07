import { NostrEvent, Event } from '../types/nostr.js';
import {
  isPublicKeyHex,
  verifySignature as verifyNostrSignature,
  calculateEventId,
  signEvent as signNostrEvent,
  getPublicKeySync
} from 'nostr-crypto-utils';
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
    return typeof pubkey === 'string' && isPublicKeyHex(pubkey);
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
        id: await calculateEventId(event),
        sig: signature
      };

      return await verifyNostrSignature(signedEvent);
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
      const pubkey = getPublicKeySync(privateKey);
      const signedEvent = await signNostrEvent({ ...event, pubkey }, privateKey);
      return {
        ...signedEvent,
        pubkey
      };
    } catch (error) {
      logger.error('Error signing event:', error);
      throw new Error('Failed to sign event');
    }
  }
}

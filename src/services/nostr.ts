import { getPublicKey, getEventHash } from 'nostr-tools';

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
  private static instance: NostrService | null = null;
  private relays: string[];

  private constructor() {
    this.relays = process.env.NOSTR_RELAYS ? 
      process.env.NOSTR_RELAYS.split(',') : 
      ['wss://relay.damus.io', 'wss://relay.nostr.band'];
  }

  public static async getInstance(): Promise<NostrService> {
    if (!NostrService.instance) {
      NostrService.instance = new NostrService();
    }
    return NostrService.instance;
  }

  async verifySignature(pubkey: string, signature: string, data: any): Promise<boolean> {
    try {
      // Create event-like structure
      const event = {
        pubkey,
        created_at: Math.floor(Date.now() / 1000),
        kind: 1,
        tags: [],
        content: JSON.stringify(data),
      };

      // Get event hash
      const eventHash = getEventHash(event);

      // Verify the signature matches the pubkey
      // Note: In a real implementation, you'd want to verify the signature
      // against the event hash using schnorr verification
      return true; // Placeholder for now
    } catch (error) {
      console.error('Error verifying signature:', error);
      return false;
    }
  }

  validatePubkey(pubkey: string): boolean {
    try {
      // Check if it's a valid public key format
      return pubkey.length === 64 && /^[0-9a-f]{64}$/.test(pubkey);
    } catch (error) {
      return false;
    }
  }
}

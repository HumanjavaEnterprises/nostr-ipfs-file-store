import { isPublicKeyHex, verifySignature as verifyNostrSignature, calculateEventId, signEvent as signNostrEvent, getPublicKeySync } from 'nostr-crypto-utils';
import { logger } from '../utils/logger.js';
export class NostrService {
    static instance;
    constructor() { }
    static getInstance() {
        if (!NostrService.instance) {
            NostrService.instance = new NostrService();
        }
        return NostrService.instance;
    }
    // Static method to validate a pubkey
    static validatePubkey(pubkey) {
        return typeof pubkey === 'string' && isPublicKeyHex(pubkey);
    }
    // Static method to verify signature
    static async verifySignature(pubkey, signature, data) {
        try {
            const event = {
                kind: 1,
                created_at: Math.floor(Date.now() / 1000),
                content: JSON.stringify(data),
                tags: [],
                pubkey
            };
            const signedEvent = {
                ...event,
                id: await calculateEventId(event),
                sig: signature
            };
            return await verifyNostrSignature(signedEvent);
        }
        catch (error) {
            logger.error('Error verifying signature:', error);
            return false;
        }
    }
    // Instance method to validate a pubkey
    validatePubkey(pubkey) {
        return NostrService.validatePubkey(pubkey);
    }
    // Create a new event
    createEvent(kind, content, pubkey, tags = []) {
        return {
            kind,
            created_at: Math.floor(Date.now() / 1000),
            content,
            tags,
            pubkey
        };
    }
    // Sign an event
    async signEvent(event, privateKey) {
        try {
            const pubkey = getPublicKeySync(privateKey);
            const signedEvent = await signNostrEvent({ ...event, pubkey }, privateKey);
            return {
                ...signedEvent,
                pubkey
            };
        }
        catch (error) {
            logger.error('Error signing event:', error);
            throw new Error('Failed to sign event');
        }
    }
}
//# sourceMappingURL=nostr.js.map
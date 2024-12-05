import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { schnorr } from '@noble/curves/secp256k1';
// Create a serialized event for hashing
function serializeEvent(event) {
    return JSON.stringify([
        0,
        event.pubkey,
        event.created_at,
        event.kind,
        event.tags,
        event.content
    ]);
}
// Generate event hash
function generateEventHash(event) {
    const serialized = serializeEvent(event);
    const hash = sha256(Buffer.from(serialized));
    return bytesToHex(hash);
}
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
        try {
            if (!pubkey)
                return false;
            // Check if it's a hex string of correct length (32 bytes = 64 hex chars)
            if (!/^[0-9a-fA-F]{64}$/.test(pubkey))
                return false;
            return true;
        }
        catch (error) {
            return false;
        }
    }
    // Static method to verify a signature
    static async verifySignature(pubkey, signature, metadata) {
        try {
            const signatureData = JSON.stringify(metadata);
            const event = {
                kind: 1,
                created_at: Math.floor(Date.now() / 1000),
                tags: [],
                content: signatureData,
                pubkey,
                sig: signature
            };
            // Generate event hash
            const id = generateEventHash(event);
            // Verify signature using schnorr
            return await schnorr.verify(hexToBytes(signature), hexToBytes(id), hexToBytes(pubkey));
        }
        catch (error) {
            console.error('Error verifying signature:', error);
            return false;
        }
    }
    // Instance method to verify a signature
    async verifySignature(pubkey, signature, data) {
        try {
            // Create event-like structure
            const event = {
                kind: 1,
                created_at: Math.floor(Date.now() / 1000),
                tags: [],
                content: JSON.stringify(data),
                pubkey,
                sig: signature
            };
            // Generate event hash
            const id = generateEventHash(event);
            // Verify signature using schnorr
            return await schnorr.verify(hexToBytes(signature), hexToBytes(id), hexToBytes(pubkey));
        }
        catch (error) {
            console.error('Error verifying signature:', error);
            return false;
        }
    }
}
//# sourceMappingURL=nostr.js.map
import { Router } from 'express';
import { SupabaseService } from '../services/supabase.js';
import { NostrService } from '../services/nostr.js';
import { enhancedLogger as logger } from '../services/enhanced-logger.service.js';
const router = Router();
const supabaseService = SupabaseService.getInstance();
// Middleware to verify Nostr authentication
const verifyNostrAuth = async (req, res, next) => {
    try {
        const pubkey = req.headers['x-nostr-pubkey'];
        const signature = req.headers['x-nostr-signature'];
        if (!pubkey || !signature) {
            return res.status(401).json({ error: 'Missing authentication headers' });
        }
        if (!NostrService.validatePubkey(pubkey)) {
            return res.status(400).json({ error: 'Invalid pubkey' });
        }
        // Create metadata object from request
        const metadata = {
            method: req.method,
            path: req.path,
            timestamp: Date.now().toString()
        };
        const isValid = await NostrService.verifySignature(pubkey, signature, metadata);
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid signature' });
        }
        req.nostrPubkey = pubkey;
        next();
    }
    catch (error) {
        logger.error('Error in Nostr authentication:', error);
        res.status(500).json({ error: 'Authentication error' });
    }
};
// Store or update a key
router.post('/', verifyNostrAuth, async (req, res) => {
    try {
        const { encrypted_key, key_type } = req.body;
        const pubkey = req.nostrPubkey;
        if (!encrypted_key || !key_type || !pubkey) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const result = await supabaseService.upsertKey({
            pubkey,
            encrypted_key,
            key_type
        });
        if (!result) {
            return res.status(500).json({ error: 'Failed to store key' });
        }
        res.status(200).json({ message: 'Key stored successfully', id: result.id });
    }
    catch (error) {
        logger.error('Error storing key:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// Get a specific key
router.get('/:keyType', verifyNostrAuth, async (req, res) => {
    try {
        const keyType = String(req.params.keyType);
        const pubkey = req.nostrPubkey;
        if (!pubkey) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const result = await supabaseService.getKey(pubkey, keyType);
        if (!result) {
            return res.status(404).json({ error: 'Key not found' });
        }
        res.status(200).json(result);
    }
    catch (error) {
        logger.error('Error retrieving key:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// List all keys for a pubkey
router.get('/', verifyNostrAuth, async (req, res) => {
    try {
        const pubkey = req.nostrPubkey;
        if (!pubkey) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const results = await supabaseService.listKeys(pubkey);
        res.status(200).json(results);
    }
    catch (error) {
        logger.error('Error listing keys:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// Delete a key
router.delete('/:keyType', verifyNostrAuth, async (req, res) => {
    try {
        const keyType = String(req.params.keyType);
        const pubkey = req.nostrPubkey;
        if (!pubkey) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const success = await supabaseService.deleteKey(pubkey, keyType);
        if (!success) {
            return res.status(404).json({ error: 'Key not found or deletion failed' });
        }
        res.status(200).json({ message: 'Key deleted successfully' });
    }
    catch (error) {
        logger.error('Error deleting key:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
export default router;
//# sourceMappingURL=keys.js.map
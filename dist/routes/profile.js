import { Router } from 'express';
import multer from 'multer';
import { NostrService } from '../services/nostr.js';
const upload = multer({
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    }
});
export const profileRoutes = (ipfsService, nostrService) => {
    const router = Router();
    // Upload profile image
    router.post('/image', upload.single('image'), async (req, res) => {
        try {
            const pubkey = req.headers['x-nostr-pubkey'];
            const signature = req.headers['x-nostr-signature'];
            if (!pubkey || !signature) {
                return res.status(400).json({ error: 'Missing Nostr authentication' });
            }
            if (!NostrService.validatePubkey(pubkey)) {
                return res.status(400).json({ error: 'Invalid pubkey' });
            }
            if (!req.file) {
                return res.status(400).json({ error: 'No image file provided' });
            }
            // Upload image to IPFS
            const imageBuffer = Buffer.from(req.file.buffer);
            const result = await ipfsService.uploadFile(imageBuffer);
            // Verify the signature
            const isValid = await nostrService.verifySignature(pubkey, signature, {
                action: 'upload',
                cid: result.cid
            });
            if (!isValid) {
                return res.status(401).json({ error: 'Invalid signature' });
            }
            res.json({
                cid: result.cid,
                url: `/ipfs/${result.cid}`
            });
        }
        catch (error) {
            console.error('Error uploading profile image:', error);
            res.status(500).json({ error: 'Failed to upload image' });
        }
    });
    // Update profile metadata
    router.post('/metadata', async (req, res) => {
        try {
            const pubkey = req.headers['x-nostr-pubkey'];
            const signature = req.headers['x-nostr-signature'];
            if (!pubkey || !signature) {
                return res.status(400).json({ error: 'Missing Nostr authentication' });
            }
            if (!NostrService.validatePubkey(pubkey)) {
                return res.status(400).json({ error: 'Invalid pubkey' });
            }
            const metadata = req.body;
            // Verify the signature
            const isValid = await nostrService.verifySignature(pubkey, signature, metadata);
            if (!isValid) {
                return res.status(401).json({ error: 'Invalid signature' });
            }
            res.json({ success: true, metadata });
        }
        catch (error) {
            console.error('Error updating profile metadata:', error);
            res.status(500).json({ error: 'Failed to update metadata' });
        }
    });
    return router;
};
//# sourceMappingURL=profile.js.map
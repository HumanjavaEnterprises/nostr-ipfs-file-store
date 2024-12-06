import { TrustedNpubsService } from '../services/trusted-npubs.js';
import { logger } from '../utils/logger.js';
export const trustedNpubsMiddleware = async (req, res, next) => {
    try {
        const npub = req.headers['x-nostr-pubkey'];
        if (!npub) {
            logger.warn('No Nostr public key provided');
            return res.status(401).json({ error: 'Nostr public key required' });
        }
        const trustedNpubsService = TrustedNpubsService.getInstance();
        const isTrusted = await trustedNpubsService.isTrustedNpub(npub);
        if (!isTrusted) {
            logger.warn(`Unauthorized access attempt from npub: ${npub}`);
            return res.status(403).json({ error: 'Unauthorized npub' });
        }
        next();
    }
    catch (error) {
        logger.error('Error in trusted npubs middleware:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};
//# sourceMappingURL=trusted-npubs.middleware.js.map
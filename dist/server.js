import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { SimplePool, nip19, getPublicKey, getSignature } from 'nostr-tools';
import { updateRateLimiter, validateUpdateRequest, errorHandler } from './middleware.js';
import { sha256 } from '@noble/hashes/sha256';
import cors from 'cors';
import helmet from 'helmet';
import { metricsRoutes } from './routes/metrics.js';
import { configureSecurityMiddleware } from './config/security.config.js';
import { logger } from './services/logger.js';
import { createServer } from 'http';
import { WebSocketService } from './services/websocket.js';
import { IPFSService } from './services/ipfs.js';
// Helper function to convert hex to Uint8Array
function hexToBytes(hex) {
    return Uint8Array.from(hex.match(/.{1,2}/g)?.map(byte => parseInt(byte, 16)) || []);
}
// Helper function to convert bytes to hex
function bytesToHex(bytes) {
    return bytes.reduce((str, byte) => str + byte.toString(16).padStart(2, '0'), '');
}
// Helper function to get event hash
function getEventHash(event) {
    const arr = [
        0,
        event.pubkey,
        event.created_at,
        event.kind,
        event.tags,
        event.content
    ];
    const str = JSON.stringify(arr);
    const hashBytes = sha256(new TextEncoder().encode(str));
    return bytesToHex(hashBytes);
}
// Helper function to sign event
async function signEvent(event, privateKeyHex) {
    const eventId = getEventHash(event);
    const sig = getSignature(event, privateKeyHex);
    return sig;
}
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = process.env.PORT || 3001;
// Basic middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Configure security middleware
configureSecurityMiddleware(app);
// Add security middleware
app.use((req, res, next) => {
    // Content Security Policy
    res.setHeader('Content-Security-Policy', "default-src 'self'; " +
        "img-src 'self' data: https: http:; " +
        "style-src 'self' 'unsafe-inline'; " +
        "script-src 'self' 'unsafe-inline'; " +
        "script-src-attr 'self' 'unsafe-inline'; " +
        "connect-src 'self' ws: wss:;");
    // Allow cross-origin images
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
});
// Create a Nostr connection pool
const pool = new SimplePool();
// List of relays to fetch profiles from
const RELAYS = [
    'wss://relay.damus.io',
    'wss://nos.lol',
    'wss://relay.nostr.band'
];
// Create HTTP server
const server = createServer(app);
// Initialize WebSocket service
const wsService = WebSocketService.getInstance();
wsService.initialize(server);
// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));
// Root route - serves the profile viewer
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});
// API routes
app.use('/metrics', metricsRoutes);
// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'healthy' });
});
// Helper function to fetch profile metadata
async function fetchProfileMetadata(pubkey) {
    try {
        const metadata = await pool.get(RELAYS, {
            kinds: [0],
            authors: [pubkey]
        });
        if (!metadata) {
            return null;
        }
        try {
            const profile = JSON.parse(metadata.content);
            // Process image URLs for immediate display
            if (profile.picture) {
                profile.picture = ensureValidImageUrl(profile.picture);
            }
            if (profile.banner) {
                profile.banner = ensureValidImageUrl(profile.banner);
            }
            // Store images in IPFS asynchronously
            storeImagesInIPFS(profile).catch(error => {
                logger.error('Error storing images in IPFS:', error);
            });
            return profile;
        }
        catch (error) {
            logger.error('Error parsing profile metadata:', error);
            return null;
        }
    }
    catch (error) {
        logger.error('Error fetching profile metadata:', error);
        return null;
    }
}
// Function to store images in IPFS asynchronously
async function storeImagesInIPFS(profile) {
    try {
        const ipfsService = new IPFSService();
        const updatedProfile = await ipfsService.storeProfileImages(profile);
        // If we successfully stored the images in IPFS, broadcast the update
        if (updatedProfile.picture_ipfs || updatedProfile.banner_ipfs) {
            logger.info('Successfully stored profile images in IPFS:', {
                picture_ipfs: updatedProfile.picture_ipfs,
                banner_ipfs: updatedProfile.banner_ipfs
            });
            // Broadcast the update through WebSocket
            broadcastProfileUpdate(updatedProfile);
        }
    }
    catch (error) {
        logger.error('Error storing images in IPFS:', error);
    }
}
// Function to broadcast profile updates
function broadcastProfileUpdate(profile) {
    // Get WebSocket service
    const wss = WebSocketService.getInstance();
    // Broadcast to all connected clients
    wss.broadcast(JSON.stringify({
        type: 'profile_update',
        data: {
            profile: profile
        }
    }));
}
// Helper function to ensure valid image URLs
function ensureValidImageUrl(url) {
    if (!url)
        return '';
    try {
        // Handle IPFS URLs first
        if (url.startsWith('ipfs://')) {
            return url.replace('ipfs://', 'https://cloudflare-ipfs.com/ipfs/');
        }
        // If it's a CID directly
        if (url.match(/^Qm[1-9A-Za-z]{44}$|^b[A-Za-z2-7]{58}$|^B[A-Za-z2-7]{58}$|^z[1-9A-Za-z]{48}$|^F[0-9A-F]{50}$/i)) {
            return `https://cloudflare-ipfs.com/ipfs/${url}`;
        }
        // Check if it's already a gateway URL
        if (url.includes('/ipfs/')) {
            return url;
        }
        // For regular URLs, validate and return as is
        new URL(url);
        return url;
    }
    catch {
        // If all else fails, return the original URL
        return url;
    }
}
// Subscribe to profile updates
async function subscribeToProfile(npub) {
    try {
        const decoded = nip19.decode(npub);
        if (decoded.type !== 'npub') {
            throw new Error('Invalid npub format');
        }
        const pubkey = decoded.data;
        const sub = pool.sub(RELAYS, [{
                kinds: [0],
                authors: [pubkey]
            }]);
        sub.on('event', (event) => {
            try {
                const profile = JSON.parse(event.content);
                broadcastProfileUpdate(profile);
            }
            catch (error) {
                logger.error('Error handling profile update:', error);
            }
        });
        return true;
    }
    catch (error) {
        logger.error('Error subscribing to profile:', error);
        return null;
    }
}
// Nostr profile endpoint
app.get('/api/profile/:npub', async (req, res) => {
    try {
        const { npub } = req.params;
        let pubkey;
        try {
            // Decode npub to get hex pubkey
            const decoded = nip19.decode(npub);
            if (decoded.type !== 'npub') {
                throw new Error('Invalid npub format');
            }
            pubkey = decoded.data;
        }
        catch (error) {
            return res.status(400).json({
                status: 'error',
                message: 'Invalid npub format'
            });
        }
        // Fetch profile metadata
        const profile = await fetchProfileMetadata(pubkey);
        if (!profile) {
            return res.status(404).json({
                status: 'error',
                message: 'Profile not found'
            });
        }
        // Subscribe to future updates for this profile
        subscribeToProfile(npub);
        res.json({
            status: 'success',
            profile
        });
    }
    catch (error) {
        logger.error('Error in /api/profile/:npub:', error);
        res.status(500).json({
            status: 'error',
            message: 'Internal server error'
        });
    }
});
// Profile update endpoint with rate limiting and validation
app.post('/api/profile/update', updateRateLimiter, validateUpdateRequest, async (req, res) => {
    try {
        const { nsec, metadata } = req.body;
        const decoded = nip19.decode(nsec);
        if (decoded.type !== 'nsec') {
            throw new Error('Invalid nsec format');
        }
        const privateKey = decoded.data;
        // Get public key from private key
        const publicKey = getPublicKey(privateKey);
        // Create the event template
        const eventTemplate = {
            kind: 0,
            pubkey: publicKey,
            created_at: Math.floor(Date.now() / 1000),
            tags: [],
            content: JSON.stringify(metadata)
        };
        // Sign the event
        const sig = await signEvent(eventTemplate, privateKey);
        const event = {
            ...eventTemplate,
            id: getEventHash(eventTemplate),
            sig
        };
        // Track publish attempts
        let publishedTo = 0;
        let lastError = null;
        // Publish to relay.maiqr.app and wait for confirmation
        const pub = pool.publish(['wss://relay.maiqr.app'], event);
        const success = await Promise.race([
            new Promise(resolve => setTimeout(() => resolve(false), 5000)),
            new Promise(resolve => {
                pub.on('ok', () => {
                    publishedTo++;
                    resolve(publishedTo >= 1);
                });
                pub.on('failed', (relay, reason) => {
                    console.error(`Failed to publish to ${relay}:`, reason);
                    lastError = reason;
                    resolve(publishedTo >= 1);
                });
            })
        ]);
        if (success) {
            res.json({
                status: 'success',
                message: 'Profile updated successfully',
                publishedTo
            });
        }
        else {
            res.status(503).json({
                status: 'error',
                message: 'Failed to publish to enough relays',
                publishedTo,
                lastError
            });
        }
    }
    catch (error) {
        console.error('Error updating profile:', error);
        res.status(500).json({
            status: 'error',
            message: error?.message || 'An unknown error occurred'
        });
    }
});
// Error handling
app.use((err, req, res, next) => {
    logger.logError(err);
    res.status(500).json({ error: 'Internal server error' });
});
app.use(errorHandler);
server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});

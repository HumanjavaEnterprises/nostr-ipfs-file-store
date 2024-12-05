import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { SimplePool, nip19, getSignature } from 'nostr-tools';
import { updateRateLimiter, validateUpdateRequest, errorHandler } from './middleware.js';
import { sha256 } from '@noble/hashes/sha256';
import cors from 'cors';
import helmet from 'helmet';
import { metricsRoutes } from './routes/metrics.js';
import uploadRoutes from './routes/upload.js';
import healthRoutes from './routes/health.js';
import keyRoutes from './routes/keys.js';
import { configureSecurityMiddleware } from './config/security.config.js';
import { enhancedLogger as logger } from './services/enhanced-logger.service.js';
import { requestLoggerMiddleware } from './middleware/request-logger.middleware.js';
import { createServer } from 'http';
import { WebSocketService } from './services/websocket.js';
import { IPFSService } from './services/ipfs.js';
import { DefaultAssetsService } from './services/default-assets.js';
import { ExpirationService } from './services/expiration.service.js';
import { NostrService } from './services/nostr.js';
import multer from 'multer';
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
// Configure middleware
app.use(cors());
app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(requestLoggerMiddleware);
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
// Helper function to sleep
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
// Initialize services
let ipfsService;
let defaultAssetsService;
let nostrService;
try {
    // Initialize IPFS service
    const ipfsInstance = await IPFSService.getInstance();
    ipfsService = ipfsInstance;
    nostrService = await NostrService.getInstance();
    defaultAssetsService = await DefaultAssetsService.getInstance();
    // Wait for IPFS to be ready
    const isReady = await IPFSService.waitForReady();
    if (!isReady) {
        logger.error('IPFS failed to initialize within timeout period');
        process.exit(1);
    }
    logger.info('IPFS service initialized successfully');
    // In development, we'll upload the default avatar now that IPFS is ready
    if (process.env.NODE_ENV === 'development') {
        logger.info('Development mode: Uploading default avatar...');
        await defaultAssetsService.uploadDefaultAvatarToIPFS()
            .catch(error => logger.error('Error uploading default avatar:', error));
    }
    else {
        // In production, attempt to upload immediately
        defaultAssetsService.uploadDefaultAvatarToIPFS()
            .catch(error => logger.error('Error uploading default avatar:', error));
    }
}
catch (error) {
    logger.error('Failed to initialize services:', error);
    process.exit(1);
}
// Initialize ExpirationService
const expirationService = ExpirationService.getInstance();
await expirationService.initialize();
// Root route - serves the profile viewer
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});
// API routes
app.use('/api/metrics', metricsRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/keys', keyRoutes);
// Initialize profile routes with required services
const { profileRoutes } = await import('./routes/profile.js');
app.use('/api', profileRoutes(ipfsService, nostrService));
// Status endpoint
app.get('/api/status', async (req, res) => {
    const ipfs = await IPFSService.getInstance();
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        ipfs: ipfs.isReady() ? 'connected' : 'initializing'
    });
});
// Health check endpoint
app.get('/api/health', async (req, res) => {
    const ipfs = await IPFSService.getInstance();
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        ipfs: ipfs.isReady() ? 'connected' : 'initializing'
    });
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
            await storeImagesInIPFS(profile).catch(error => {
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
        if (profile.picture) {
            const imageResponse = await fetch(profile.picture);
            const arrayBuffer = await imageResponse.arrayBuffer();
            const imageBuffer = Buffer.from(arrayBuffer);
            const result = await ipfsService.addBuffer(imageBuffer);
            const gatewayUrl = await ipfsService.getPublicGatewayUrl();
            profile.picture = `${gatewayUrl}/ipfs/${result.cid}`;
        }
        if (profile.banner) {
            const bannerResponse = await fetch(profile.banner);
            const arrayBuffer = await bannerResponse.arrayBuffer();
            const bannerBuffer = Buffer.from(arrayBuffer);
            const result = await ipfsService.addBuffer(bannerBuffer);
            const gatewayUrl = await ipfsService.getPublicGatewayUrl();
            profile.banner = `${gatewayUrl}/ipfs/${result.cid}`;
        }
    }
    catch (error) {
        logger.error('Error storing images in IPFS:', error);
        throw error;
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
        const { profile } = req.body;
        // Store images in IPFS if they are URLs
        if (profile.picture && profile.picture.startsWith('http')) {
            const imageResponse = await fetch(profile.picture);
            const arrayBuffer = await imageResponse.arrayBuffer();
            const imageBuffer = Buffer.from(arrayBuffer);
            const result = await ipfsService.addBuffer(imageBuffer);
            const gatewayUrl = await ipfsService.getPublicGatewayUrl();
            profile.picture = `${gatewayUrl}/ipfs/${result.cid}`;
        }
        // Rest of the function...
    }
    catch (error) {
        // Error handling...
    }
});
// Initialize multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    }
});
// File upload endpoint
app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }
        const ipfsService = await IPFSService.getInstance();
        const result = await ipfsService.addBuffer(req.file.buffer);
        if (!result?.cid) {
            return res.status(500).json({ error: 'Failed to upload to IPFS' });
        }
        const gateway = await ipfsService.getPublicGatewayUrl();
        const ipfsUrl = `${gateway}/ipfs/${result.cid}`;
        res.json({
            success: true,
            cid: result.cid,
            url: ipfsUrl
        });
    }
    catch (error) {
        logger.error('Error uploading file:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// Error handling
app.use((err, req, res, next) => {
    logger.error('Unhandled error', {
        error: err.message,
        stack: err.stack,
        requestId: req.requestId
    });
    res.status(500).json({ error: 'Internal server error' });
});
app.use(errorHandler);
server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
//# sourceMappingURL=server.js.map
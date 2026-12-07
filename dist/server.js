import express from 'express';
import { Server } from 'http';
import { realpathSync } from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketService } from './services/websocket.js';
import { IPFSService } from './services/ipfs.js';
import { logger } from './utils/logger.js';
import { fileUploadMiddleware } from './middleware/file-upload.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthCheck } from './middleware/health-check.js';
import { DefaultAssetsService } from './services/default-assets.js';
import { corsMiddleware, helmetMiddleware, apiRateLimiter, uploadRateLimiter, rejectForeignOrigin, requireAllowedContent, isValidCid, trustProxyFn, allowedOrigins, InvalidTrustProxyError } from './security.js';
export class AppServer {
    static instance;
    app;
    server;
    wsService;
    ipfsService;
    constructor() {
        this.app = express();
        this.server = new Server(this.app);
        this.wsService = WebSocketService.getInstance();
        this.ipfsService = IPFSService.getInstance();
        this.setupMiddleware();
        this.setupRoutes();
    }
    static getInstance() {
        if (!AppServer.instance) {
            AppServer.instance = new AppServer();
        }
        return AppServer.instance;
    }
    setupMiddleware() {
        this.app.disable('x-powered-by');
        allowedOrigins(); // warn about invalid ALLOWED_ORIGINS entries at startup
        // Same trust rules as the WebSocket side (clientIp in security.ts).
        this.app.set('trust proxy', trustProxyFn());
        this.app.use(helmetMiddleware());
        this.app.use(corsMiddleware());
        this.app.use(rejectForeignOrigin);
        this.app.use(apiRateLimiter());
        this.app.post('/upload', uploadRateLimiter);
        this.app.use(express.json({ limit: '100kb' }));
        // Serve the page shipped with the package, wherever the process is started from.
        this.app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
        this.app.use(healthCheck);
    }
    setupRoutes() {
        // File upload endpoint
        this.app.post('/upload', fileUploadMiddleware, requireAllowedContent, async (req, res) => {
            try {
                const file = req.file;
                if (!file) {
                    return res.status(400).json({ error: 'No file provided' });
                }
                const result = await this.ipfsService.uploadFile(file.buffer, {
                    filename: file.originalname,
                    mimetype: file.mimetype
                });
                const gateway = await this.ipfsService.getPublicGatewayUrl();
                res.json({
                    cid: result.cid,
                    size: result.size,
                    filename: file.originalname,
                    url: `${gateway}/ipfs/${result.cid}`
                });
            }
            catch (error) {
                logger.error('Error uploading file:', error);
                res.status(500).json({ error: 'Failed to upload file' });
            }
        });
        // Get file info endpoint
        this.app.get('/ipfs/:cid', async (req, res) => {
            try {
                const { cid } = req.params;
                if (!isValidCid(cid)) {
                    return res.status(400).json({ error: 'Invalid CID' });
                }
                const gateway = await this.ipfsService.getPublicGatewayUrl();
                res.json({
                    cid,
                    url: `${gateway}/ipfs/${cid}`
                });
            }
            catch (error) {
                logger.error('Error getting file info:', error);
                res.status(500).json({ error: 'Failed to get file info' });
            }
        });
        // Node status endpoint
        this.app.get('/status', async (req, res) => {
            try {
                const [stats, peers] = await Promise.all([
                    this.ipfsService.getStats(),
                    this.ipfsService.getPeerCount()
                ]);
                res.json({
                    stats,
                    peers,
                    status: 'ok'
                });
            }
            catch (error) {
                logger.error('Error getting node status:', error);
                res.status(500).json({ error: 'Failed to get node status' });
            }
        });
        this.app.use(errorHandler);
    }
    async initialize() {
        try {
            // Initialize default assets
            const defaultAssets = await DefaultAssetsService.getInstance();
            const avatarUrl = await defaultAssets.uploadDefaultAvatarToIPFS();
            if (avatarUrl) {
                logger.info(`Default avatar available at: ${avatarUrl}`);
            }
            else {
                logger.warn('Failed to upload default avatar to IPFS');
            }
        }
        catch (error) {
            logger.error('Error during server initialization:', error);
        }
    }
    async start(port = 3000) {
        await new Promise((resolve, reject) => {
            const onError = (err) => reject(err);
            this.server.once('error', onError);
            this.server.listen(port, () => {
                this.server.off('error', onError);
                logger.info(`Server started on port ${port}`);
                resolve();
            });
        });
        this.wsService.initialize(this.server);
        await this.initialize();
    }
    /** Close the WebSocket server and the HTTP server. */
    async stop() {
        this.wsService.close();
        this.server.closeAllConnections?.();
        await new Promise((resolve) => this.server.close(() => resolve()));
    }
    getHttpServer() {
        return this.server;
    }
}
// Start the server only when this file is run directly (node dist/server.js),
// not when it is imported as a module.
function isMainModule() {
    if (!process.argv[1])
        return false;
    try {
        return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
    }
    catch {
        return false;
    }
}
if (isMainModule()) {
    const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
    let app;
    try {
        app = AppServer.getInstance();
    }
    catch (err) {
        if (err instanceof InvalidTrustProxyError) {
            console.error('nostr-ipfs-file-store: invalid TRUST_PROXY value');
        }
        else {
            console.error(`nostr-ipfs-file-store: could not start server: ${err.message}`);
        }
        process.exit(1);
    }
    const shutdown = (signal) => {
        logger.info(`Received ${signal}, shutting down`);
        app.stop().then(() => process.exit(0), () => process.exit(1));
    };
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
    try {
        await app.start(port);
    }
    catch (err) {
        const e = err;
        const reason = e.code === 'EADDRINUSE' ? `port ${port} is already in use` : e.message;
        console.error(`nostr-ipfs-file-store: could not start server: ${reason}`);
        process.exit(1);
    }
}
//# sourceMappingURL=server.js.map
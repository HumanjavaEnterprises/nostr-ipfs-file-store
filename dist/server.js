import express from 'express';
import cors from 'cors';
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
        this.app.use(cors());
        this.app.use(express.json());
        this.app.use(express.static('public'));
        this.app.use(healthCheck);
    }
    setupRoutes() {
        // File upload endpoint
        this.app.post('/upload', fileUploadMiddleware, async (req, res) => {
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
        await this.initialize();
        this.server.listen(port, () => {
            logger.info(`Server started on port ${port}`);
        });
        this.wsService.initialize(this.server);
        logger.info('WebSocket server initialized');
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
    AppServer.getInstance().start(port);
}
//# sourceMappingURL=server.js.map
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
import { buildIsAllowed, uploadAuthMode, precheckUploadAuth, checkUploadBytes, InvalidUploadAuthConfigError, type IsAllowed, type UploadAuthMode, type UploadAuthPrecheckResult } from './upload-auth.js';
import type { Request, Response, NextFunction } from 'express';
import { publicBase, publicHostname, configuredPublicUrl, InvalidPublicUrlError } from './public-base.js';
import { corsMiddleware, helmetMiddleware, apiRateLimiter, uploadRateLimiter, rejectForeignOrigin, requireAllowedContent, isValidCid, trustProxyFn, allowedOrigins, InvalidTrustProxyError } from './security.js';

export interface AppServerOptions {
  /** Extra allowlist check for uploads, combined with UPLOAD_ALLOWED_PUBKEYS. */
  isAllowed?: IsAllowed;
}

export class AppServer {
  private static instance: AppServer;
  private app: express.Application;
  private server: Server;
  private wsService: WebSocketService;
  private ipfsService: IPFSService;
  private authMode: UploadAuthMode;
  private isAllowed: IsAllowed | undefined;

  private constructor(options: AppServerOptions = {}) {
    // Read the auth settings first so a bad value stops startup before anything listens.
    this.authMode = uploadAuthMode();
    const publicUrl = configuredPublicUrl(); // throws InvalidPublicUrlError on a bad value
    this.isAllowed = buildIsAllowed(options.isAllowed);
    this.app = express();
    this.server = new Server(this.app);
    this.wsService = WebSocketService.getInstance();
    this.wsService.configureAuth(this.authMode, this.isAllowed);
    if (this.authMode === 'off') {
      logger.warn('UPLOAD_AUTH=off: uploads are accepted without a signed Nostr auth event. Anyone who can reach this server can pin files to your IPFS node.');
    }
    if (this.authMode === 'required' && !publicUrl) {
      logger.warn('PUBLIC_URL is not set: NIP-98 URLs and Blossom server tags are compared with the request\'s Host header. Set PUBLIC_URL in production.');
    }
    this.ipfsService = IPFSService.getInstance();
    this.setupMiddleware();
    this.setupRoutes();
  }

  /** Options apply only to the first call, which creates the instance. */
  static getInstance(options?: AppServerOptions): AppServer {
    if (!AppServer.instance) {
      AppServer.instance = new AppServer(options);
    }
    return AppServer.instance;
  }

  private setupMiddleware(): void {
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

  private setupRoutes(): void {
    // File upload endpoint
    this.app.post('/upload', this.precheckUploadAuth, fileUploadMiddleware, this.requireUploadAuth, requireAllowedContent, async (req, res) => {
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
      } catch (error) {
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
      } catch (error) {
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
      } catch (error) {
        logger.error('Error getting node status:', error);
        res.status(500).json({ error: 'Failed to get node status' });
      }
    });

    this.app.use(errorHandler);
  }

  /**
   * Run every auth check that does not need the file before multer reads the
   * body, so a refused request is answered without reading its upload.
   */
  private precheckUploadAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (this.authMode === 'off') return next();
    if (!req.get('authorization')) {
      this.refuseBeforeBody(req, res);
      res.status(401).json({ error: 'Upload requires a signed Nostr auth event (Authorization: Nostr ...)' });
      return;
    }
    const base = publicBase(req);
    const result = await precheckUploadAuth({
      header: req.get('authorization'),
      url: base + req.originalUrl,
      method: req.method,
      serverDomain: publicHostname(base),
      isAllowed: this.isAllowed,
    });
    if (!result.ok) {
      this.refuseBeforeBody(req, res);
      res.status(result.status).json({ error: result.reason });
      return;
    }
    res.locals.uploadAuth = result;
    next();
  };

  /**
   * A refused upload is answered with `Connection: close` and its body is not
   * read: the request stream is paused, and the socket is closed once the
   * response has been flushed.
   */
  private refuseBeforeBody(req: Request, res: Response): void {
    res.set('Connection', 'close');
    req.pause();
    res.once('finish', () => {
      const socket = req.socket;
      socket.end();
      // Give the client a moment to read the response, then drop the connection.
      setTimeout(() => socket.destroy(), 1000).unref();
    });
  }

  /** Match the prechecked auth event's hash against the uploaded bytes. */
  private requireUploadAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (this.authMode === 'off') return next();
    if (!req.file) {
      res.status(400).json({ error: 'No file provided' });
      return;
    }
    const pre = res.locals.uploadAuth as UploadAuthPrecheckResult | undefined;
    if (!pre?.ok) {
      res.status(401).json({ error: 'invalid auth event' });
      return;
    }
    const result = await checkUploadBytes(pre, req.file.buffer);
    if (!result.ok) {
      res.status(result.status).json({ error: result.reason });
      return;
    }
    res.locals.nostrPubkey = result.pubkey;
    next();
  };

  private async initialize(): Promise<void> {
    try {
      // Initialize default assets
      const defaultAssets = await DefaultAssetsService.getInstance();
      const avatarUrl = await defaultAssets.uploadDefaultAvatarToIPFS();
      if (avatarUrl) {
        logger.info(`Default avatar available at: ${avatarUrl}`);
      } else {
        logger.warn('Failed to upload default avatar to IPFS');
      }
    } catch (error) {
      logger.error('Error during server initialization:', error);
    }
  }

  public async start(port: number = 3000): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => reject(err);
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
  public async stop(): Promise<void> {
    this.wsService.close();
    this.server.closeAllConnections?.();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  getHttpServer(): Server {
    return this.server;
  }
}

// Start the server only when this file is run directly (node dist/server.js),
// not when it is imported as a module.
function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  let app: AppServer;
  try {
    app = AppServer.getInstance();
  } catch (err) {
    if (err instanceof InvalidTrustProxyError) {
      console.error('nostr-ipfs-file-store: invalid TRUST_PROXY value');
    } else if (err instanceof InvalidUploadAuthConfigError || err instanceof InvalidPublicUrlError) {
      console.error(`nostr-ipfs-file-store: ${err.message}`);
    } else {
      console.error(`nostr-ipfs-file-store: could not start server: ${(err as Error).message}`);
    }
    process.exit(1);
  }
  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}, shutting down`);
    app.stop().then(() => process.exit(0), () => process.exit(1));
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  try {
    await app.start(port);
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    const reason = e.code === 'EADDRINUSE' ? `port ${port} is already in use` : e.message;
    console.error(`nostr-ipfs-file-store: could not start server: ${reason}`);
    process.exit(1);
  }
}

import { Express, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { RateLimitService } from '../services/rate-limit.js';
import { 
  defaultRateLimits, 
  isUploadRequest, 
  isDownloadRequest 
} from './rate-limit.config.js';

export const configureSecurityMiddleware = (app: Express): void => {
  // Basic security headers with helmet
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", "https:"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: true,
    crossOriginOpenerPolicy: true,
    crossOriginResourcePolicy: { policy: "same-site" },
    dnsPrefetchControl: true,
    frameguard: { action: "deny" },
    hidePoweredBy: true,
    hsts: true,
    ieNoOpen: true,
    noSniff: true,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    xssFilter: true,
  }));

  // Rate limiting for uploads
  const uploadLimiter = new RateLimitService({
    ...defaultRateLimits.upload,
    keyGenerator: (req: Request) => {
      const pubkey = req.headers['x-nostr-pubkey'];
      return `upload-${req.ip}-${pubkey || ''}`;
    },
    message: 'Too many uploads, please try again later',
    skip: (req: Request) => !isUploadRequest(req)
  });

  // Rate limiting for downloads
  const downloadLimiter = new RateLimitService({
    ...defaultRateLimits.download,
    keyGenerator: (req: Request) => {
      const pubkey = req.headers['x-nostr-pubkey'];
      return `download-${req.ip}-${pubkey || ''}`;
    },
    message: 'Too many downloads, please try again later',
    skip: (req: Request) => !isDownloadRequest(req)
  });

  // General API rate limiting
  const apiLimiter = new RateLimitService({
    ...defaultRateLimits.api,
    keyGenerator: (req: Request) => {
      const pubkey = req.headers['x-nostr-pubkey'];
      return `api-${req.ip}-${pubkey || ''}`;
    },
    skip: (req: Request) => isUploadRequest(req) || isDownloadRequest(req)
  });

  // Apply rate limiters
  app.use(uploadLimiter.middleware());
  app.use(downloadLimiter.middleware());
  app.use(apiLimiter.middleware());

  // CORS configuration
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.header('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGINS || '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-nostr-pubkey');
    next();
  });
};

export default configureSecurityMiddleware;

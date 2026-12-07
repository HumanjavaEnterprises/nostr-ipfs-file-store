import helmet from 'helmet';
import { RateLimitService } from '../services/rate-limit.js';
import { logger, SecurityEventType } from '../services/logger.js';
import { defaultRateLimits, isUploadRequest, isDownloadRequest } from './rate-limit.config.js';
// Magic byte signatures for common file types
const MAGIC_BYTES = {
    'image/jpeg': [0xFF, 0xD8, 0xFF],
    'image/png': [0x89, 0x50, 0x4E, 0x47],
    'image/gif': [0x47, 0x49, 0x46],
    'image/webp': [0x52, 0x49, 0x46, 0x46], // RIFF header
    'application/pdf': [0x25, 0x50, 0x44, 0x46],
};
/**
 * Validate that a file buffer's magic bytes match the declared MIME type.
 * Returns true for MIME types without known signatures (allowlist approach).
 */
export function validateMagicBytes(buffer, mimeType) {
    const expected = MAGIC_BYTES[mimeType];
    if (!expected)
        return true; // allow types we don't have signatures for
    if (buffer.length < expected.length)
        return false;
    return expected.every((byte, i) => buffer[i] === byte);
}
export const configureSecurityMiddleware = (app) => {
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
    // HTTP request logging middleware
    app.use((req, res, next) => {
        const start = Date.now();
        res.on('finish', () => {
            const duration = Date.now() - start;
            logger.logHttp(req, res, duration);
        });
        next();
    });
    // Rate limiting for uploads with logging
    const uploadLimiter = new RateLimitService({
        ...defaultRateLimits.upload,
        keyGenerator: (req) => {
            const pubkey = req.headers['x-nostr-pubkey'];
            return `upload-${req.ip}-${pubkey || ''}`;
        },
        message: 'Too many uploads, please try again later',
        skip: (req) => !isUploadRequest(req),
        handler: (req) => {
            logger.logSecurityEvent({
                type: SecurityEventType.RATE_LIMIT_EXCEEDED,
                ip: req.ip || req.socket.remoteAddress || 'unknown',
                method: req.method,
                path: req.path,
                userAgent: req.get('user-agent'),
                message: 'Upload rate limit exceeded'
            });
        }
    });
    // Rate limiting for downloads with logging
    const downloadLimiter = new RateLimitService({
        ...defaultRateLimits.download,
        keyGenerator: (req) => {
            const pubkey = req.headers['x-nostr-pubkey'];
            return `download-${req.ip}-${pubkey || ''}`;
        },
        message: 'Too many downloads, please try again later',
        skip: (req) => !isDownloadRequest(req),
        handler: (req) => {
            logger.logSecurityEvent({
                type: SecurityEventType.RATE_LIMIT_EXCEEDED,
                ip: req.ip || req.socket.remoteAddress || 'unknown',
                method: req.method,
                path: req.path,
                userAgent: req.get('user-agent'),
                message: 'Download rate limit exceeded'
            });
        }
    });
    // General API rate limiting with logging
    const apiLimiter = new RateLimitService({
        ...defaultRateLimits.api,
        keyGenerator: (req) => {
            const pubkey = req.headers['x-nostr-pubkey'];
            return `api-${req.ip}-${pubkey || ''}`;
        },
        skip: (req) => isUploadRequest(req) || isDownloadRequest(req),
        handler: (req) => {
            logger.logSecurityEvent({
                type: SecurityEventType.RATE_LIMIT_EXCEEDED,
                ip: req.ip || req.socket.remoteAddress || 'unknown',
                method: req.method,
                path: req.path,
                userAgent: req.get('user-agent'),
                message: 'API rate limit exceeded'
            });
        }
    });
    // Apply rate limiters
    app.use(uploadLimiter.middleware());
    app.use(downloadLimiter.middleware());
    app.use(apiLimiter.middleware());
    // File size and type validation middleware
    app.use((req, res, next) => {
        if (isUploadRequest(req)) {
            const contentLength = parseInt(req.headers['content-length'] || '0', 10);
            const maxSize = parseInt(process.env.IPFS_MAX_FILE_SIZE || '5242880', 10); // 5MB default
            if (contentLength > maxSize) {
                logger.logSecurityEvent({
                    type: SecurityEventType.FILE_TOO_LARGE,
                    ip: req.ip || req.socket.remoteAddress || 'unknown',
                    method: req.method,
                    path: req.path,
                    userAgent: req.get('user-agent'),
                    message: 'File size exceeds maximum allowed',
                    data: { contentLength, maxSize }
                });
                return res.status(413).json({ error: 'File too large' });
            }
            const contentType = req.headers['content-type'];
            const allowedTypes = (process.env.IPFS_ALLOWED_MIME_TYPES || '').split(',');
            if (contentType && !allowedTypes.includes(contentType)) {
                logger.logSecurityEvent({
                    type: SecurityEventType.INVALID_FILE_TYPE,
                    ip: req.ip || req.socket.remoteAddress || 'unknown',
                    method: req.method,
                    path: req.path,
                    userAgent: req.get('user-agent'),
                    message: 'Invalid file type',
                    data: { contentType, allowedTypes }
                });
                return res.status(415).json({ error: 'Invalid file type' });
            }
        }
        next();
    });
    // CORS configuration
    app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGINS || '*');
        res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-nostr-pubkey');
        next();
    });
    // Global error handler
    app.use((err, req, res, next) => {
        logger.logError(err, req);
        res.status(500).json({ error: 'Internal server error' });
    });
};
export default configureSecurityMiddleware;
//# sourceMappingURL=security.config.js.map
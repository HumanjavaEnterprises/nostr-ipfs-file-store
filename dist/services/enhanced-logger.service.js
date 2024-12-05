import winston from 'winston';
import 'winston-daily-rotate-file';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import os from 'os';
// Log levels with corresponding priorities
const LOG_LEVELS = {
    error: 0, // Errors that need immediate attention
    warn: 1, // Warning conditions
    info: 2, // Normal but significant conditions
    http: 3, // HTTP request-specific information
    debug: 4, // Debug-level messages
    trace: 5, // Detailed debug information
};
// Log categories for better organization
export var LogCategory;
(function (LogCategory) {
    LogCategory["SECURITY"] = "security";
    LogCategory["PERFORMANCE"] = "performance";
    LogCategory["APPLICATION"] = "application";
    LogCategory["REQUEST"] = "request";
    LogCategory["SYSTEM"] = "system";
})(LogCategory || (LogCategory = {}));
class EnhancedLoggerService {
    static instance;
    logger;
    requestContextMap;
    constructor() {
        this.requestContextMap = new Map();
        this.logger = this.initializeLogger();
    }
    static getInstance() {
        if (!EnhancedLoggerService.instance) {
            EnhancedLoggerService.instance = new EnhancedLoggerService();
        }
        return EnhancedLoggerService.instance;
    }
    initializeLogger() {
        const isProd = process.env.NODE_ENV === 'production';
        const logDir = isProd ? '/var/log/ipfs-store' : path.join(process.cwd(), 'logs');
        // Create custom format
        const customFormat = winston.format.combine(winston.format.timestamp(), winston.format.errors({ stack: true }), winston.format.json());
        // Create rotating file transport for application logs
        const applicationRotateTransport = new winston.transports.DailyRotateFile({
            filename: path.join(logDir, 'application-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            maxSize: '20m',
            maxFiles: '14d',
            format: customFormat,
        });
        // Create rotating file transport for security logs
        const securityRotateTransport = new winston.transports.DailyRotateFile({
            filename: path.join(logDir, 'security-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            maxSize: '20m',
            maxFiles: '30d',
            format: customFormat,
            level: 'warn',
        });
        // Create rotating file transport for request logs
        const requestRotateTransport = new winston.transports.DailyRotateFile({
            filename: path.join(logDir, 'request-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            maxSize: '20m',
            maxFiles: '7d',
            format: customFormat,
        });
        return winston.createLogger({
            levels: LOG_LEVELS,
            format: customFormat,
            defaultMeta: {
                hostname: os.hostname(),
                pid: process.pid,
                environment: process.env.NODE_ENV || 'development',
            },
            transports: [
                applicationRotateTransport,
                securityRotateTransport,
                requestRotateTransport,
                new winston.transports.Console({
                    format: winston.format.combine(winston.format.colorize(), winston.format.printf(({ timestamp, level, message, requestId, category, ...meta }) => {
                        const metaStr = Object.keys(meta).length ?
                            '\n' + JSON.stringify(meta, null, 2) : '';
                        const reqId = requestId ? ` [${requestId}]` : '';
                        const cat = category ? ` [${category}]` : '';
                        return `${timestamp} [${level.toUpperCase()}]${reqId}${cat}: ${message}${metaStr}`;
                    })),
                }),
            ],
            exceptionHandlers: [
                new winston.transports.DailyRotateFile({
                    filename: path.join(logDir, 'exceptions-%DATE%.log'),
                    datePattern: 'YYYY-MM-DD',
                    maxSize: '20m',
                    maxFiles: '30d',
                    format: customFormat,
                }),
            ],
            rejectionHandlers: [
                new winston.transports.DailyRotateFile({
                    filename: path.join(logDir, 'rejections-%DATE%.log'),
                    datePattern: 'YYYY-MM-DD',
                    maxSize: '20m',
                    maxFiles: '30d',
                    format: customFormat,
                }),
            ],
        });
    }
    // Request context management
    initRequestContext(req) {
        const requestId = uuidv4();
        this.requestContextMap.set(requestId, {
            requestId,
            startTime: Date.now(),
            userId: req.user?.id,
            ip: req.ip,
        });
        return requestId;
    }
    clearRequestContext(requestId) {
        this.requestContextMap.delete(requestId);
    }
    getRequestContext(requestId) {
        return this.requestContextMap.get(requestId);
    }
    // Logging methods with categories
    logRequest(req, res, requestId) {
        const context = this.getRequestContext(requestId);
        if (!context)
            return;
        const duration = Date.now() - context.startTime;
        const logData = {
            requestId,
            method: req.method,
            url: req.url,
            status: res.statusCode,
            duration,
            ip: context.ip,
            userAgent: req.get('user-agent'),
            userId: context.userId,
        };
        this.logger.log({
            level: 'http',
            message: `${req.method} ${req.url} ${res.statusCode} ${duration}ms`,
            category: LogCategory.REQUEST,
            ...logData,
        });
    }
    logSecurity(message, metadata = {}) {
        this.logger.warn({
            message,
            category: LogCategory.SECURITY,
            ...metadata,
        });
    }
    logPerformance(message, metadata = {}) {
        this.logger.info({
            message,
            category: LogCategory.PERFORMANCE,
            ...metadata,
        });
    }
    // Standard logging methods with enhanced metadata
    error(message, metadata = {}) {
        this.logger.error({
            message,
            category: LogCategory.APPLICATION,
            ...metadata,
        });
    }
    warn(message, metadata = {}) {
        this.logger.warn({
            message,
            category: LogCategory.APPLICATION,
            ...metadata,
        });
    }
    info(message, metadata = {}) {
        this.logger.info({
            message,
            category: LogCategory.APPLICATION,
            ...metadata,
        });
    }
    debug(message, metadata = {}) {
        this.logger.debug({
            message,
            category: LogCategory.APPLICATION,
            ...metadata,
        });
    }
    trace(message, metadata = {}) {
        this.logger.log({
            level: 'trace',
            message,
            category: LogCategory.APPLICATION,
            ...metadata,
        });
    }
}
export const enhancedLogger = EnhancedLoggerService.getInstance();
const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
    defaultMeta: { service: 'nostr-ipfs-file-store' },
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(winston.format.colorize(), winston.format.simple())
        }),
        new winston.transports.File({
            filename: 'error.log',
            level: 'error',
            dirname: 'logs'
        }),
        new winston.transports.File({
            filename: 'combined.log',
            dirname: 'logs'
        })
    ]
});
// Add request context
export const addRequestContext = (req, res, next) => {
    const requestId = req.headers['x-request-id'] || Math.random().toString(36).substring(7);
    req.requestId = requestId;
    logger.defaultMeta = { ...logger.defaultMeta, requestId };
    next();
};
export { logger };
//# sourceMappingURL=enhanced-logger.service.js.map
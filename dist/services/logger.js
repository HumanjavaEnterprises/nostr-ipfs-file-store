import winston from 'winston';
import path from 'path';
// Define log levels and colors
const logLevels = {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    debug: 4,
};
const isProd = process.env.NODE_ENV === 'production';
// Create winston logger instance
const winstonLogger = winston.createLogger({
    levels: logLevels,
    format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
    transports: [
        // Write all logs to security.log
        new winston.transports.File({
            filename: path.join(process.cwd(), 'logs', 'security.log'),
            level: 'warn', // Only write warnings and errors for fail2ban
        }),
        // Write all logs to combined.log
        new winston.transports.File({
            filename: path.join(process.cwd(), 'logs', 'combined.log'),
        }),
        // Console output for PM2 to capture
        new winston.transports.Console({
            format: winston.format.combine(winston.format.colorize(), winston.format.printf(({ timestamp, level, message, ...meta }) => {
                // Format for PM2 log readability
                const metaStr = Object.keys(meta).length ?
                    '\n' + JSON.stringify(meta, null, 2) : '';
                return `${timestamp} [${level.toUpperCase()}]: ${message}${metaStr}`;
            })),
        }),
    ],
    // Ensure errors are also written to stderr for PM2
    exceptionHandlers: [
        new winston.transports.Console({
            format: winston.format.combine(winston.format.colorize(), winston.format.printf(({ timestamp, message, stack }) => {
                return `${timestamp} [ERROR]: ${message}\n${stack}`;
            })),
        })
    ],
    // Exit on unhandled exceptions after logging
    exitOnError: isProd
});
// Security event types
export var SecurityEventType;
(function (SecurityEventType) {
    SecurityEventType["RATE_LIMIT_EXCEEDED"] = "RATE_LIMIT_EXCEEDED";
    SecurityEventType["INVALID_FILE_TYPE"] = "INVALID_FILE_TYPE";
    SecurityEventType["FILE_TOO_LARGE"] = "FILE_TOO_LARGE";
    SecurityEventType["MALFORMED_REQUEST"] = "MALFORMED_REQUEST";
    SecurityEventType["UNAUTHORIZED_ACCESS"] = "UNAUTHORIZED_ACCESS";
    SecurityEventType["IPFS_ERROR"] = "IPFS_ERROR";
})(SecurityEventType || (SecurityEventType = {}));
class LoggerService {
    static instance;
    logger;
    constructor() {
        this.logger = winstonLogger;
    }
    static getInstance() {
        if (!LoggerService.instance) {
            LoggerService.instance = new LoggerService();
        }
        return LoggerService.instance;
    }
    logSecurityEvent(event) {
        this.logger.warn({
            type: event.type,
            ip: event.ip,
            method: event.method,
            path: event.path,
            userAgent: event.userAgent,
            message: event.message,
            data: event.data,
            timestamp: new Date().toISOString(),
        });
    }
    logError(error, req) {
        this.logger.error({
            error: {
                message: error.message,
                stack: error.stack,
            },
            request: req ? {
                method: req.method,
                path: req.path,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            } : undefined,
            timestamp: new Date().toISOString(),
        });
    }
    logInfo(message, data) {
        this.logger.info({
            message,
            data,
            timestamp: new Date().toISOString(),
        });
    }
    logHttp(req, res, responseTime) {
        this.logger.http({
            method: req.method,
            path: req.path,
            ip: req.ip,
            userAgent: req.get('user-agent'),
            statusCode: res.statusCode,
            responseTime,
            timestamp: new Date().toISOString(),
        });
    }
    debug(message, ...args) {
        this.logger.debug(message, ...args);
    }
    info(message, ...args) {
        this.logger.info(message, ...args);
    }
    warn(message, ...args) {
        this.logger.warn(message, ...args);
    }
    error(message, ...args) {
        this.logger.error(message, ...args);
    }
}
export const logger = LoggerService.getInstance();
//# sourceMappingURL=logger.js.map
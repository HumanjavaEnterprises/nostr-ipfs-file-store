import winston from 'winston';
import { Request, Response } from 'express';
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
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    // Write all logs to security.log
    new winston.transports.File({
      filename: path.join(process.cwd(), 'logs', 'security.log'),
      level: 'warn',  // Only write warnings and errors for fail2ban
    }),
    // Write all logs to combined.log
    new winston.transports.File({
      filename: path.join(process.cwd(), 'logs', 'combined.log'),
    }),
    // Console output for PM2 to capture
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          // Format for PM2 log readability
          const metaStr = Object.keys(meta).length ? 
            '\n' + JSON.stringify(meta, null, 2) : '';
          return `${timestamp} [${level.toUpperCase()}]: ${message}${metaStr}`;
        })
      ),
    }),
  ],
  // Ensure errors are also written to stderr for PM2
  exceptionHandlers: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, message, stack }) => {
          return `${timestamp} [ERROR]: ${message}\n${stack}`;
        })
      ),
    })
  ],
  // Exit on unhandled exceptions after logging
  exitOnError: isProd
});

// Security event types
export enum SecurityEventType {
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  INVALID_FILE_TYPE = 'INVALID_FILE_TYPE',
  FILE_TOO_LARGE = 'FILE_TOO_LARGE',
  MALFORMED_REQUEST = 'MALFORMED_REQUEST',
  UNAUTHORIZED_ACCESS = 'UNAUTHORIZED_ACCESS',
  IPFS_ERROR = 'IPFS_ERROR',
}

export interface SecurityEvent {
  type: SecurityEventType;
  ip: string;
  method: string;
  path: string;
  userAgent?: string;
  message: string;
  data?: any;
}

class LoggerService {
  private static instance: LoggerService;
  private logger: winston.Logger;

  private constructor() {
    this.logger = winstonLogger;
  }

  static getInstance(): LoggerService {
    if (!LoggerService.instance) {
      LoggerService.instance = new LoggerService();
    }
    return LoggerService.instance;
  }

  logSecurityEvent(event: SecurityEvent): void {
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

  logError(error: Error, req?: Request): void {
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

  logInfo(message: string, data?: any): void {
    this.logger.info({
      message,
      data,
      timestamp: new Date().toISOString(),
    });
  }

  logHttp(req: Request, res: Response, responseTime: number): void {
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

  debug(message: string, ...args: any[]) {
    this.logger.debug(message, ...args);
  }

  info(message: string, ...args: any[]) {
    this.logger.info(message, ...args);
  }

  warn(message: string, ...args: any[]) {
    this.logger.warn(message, ...args);
  }

  error(message: string, ...args: any[]) {
    this.logger.error(message, ...args);
  }
}

export const logger = LoggerService.getInstance();

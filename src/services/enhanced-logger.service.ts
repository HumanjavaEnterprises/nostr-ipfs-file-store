import winston from 'winston';
import 'winston-daily-rotate-file';
import { Request, Response } from 'express';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import os from 'os';

// Log levels with corresponding priorities
const LOG_LEVELS = {
  error: 0,   // Errors that need immediate attention
  warn: 1,    // Warning conditions
  info: 2,    // Normal but significant conditions
  http: 3,    // HTTP request-specific information
  debug: 4,   // Debug-level messages
  trace: 5,   // Detailed debug information
};

// Log categories for better organization
export enum LogCategory {
  SECURITY = 'security',
  PERFORMANCE = 'performance',
  APPLICATION = 'application',
  REQUEST = 'request',
  SYSTEM = 'system',
}

interface LogMetadata {
  requestId?: string;
  category: LogCategory;
  timestamp: string;
  hostname: string;
  pid: number;
  environment: string;
  [key: string]: any;
}

interface RequestLogContext {
  requestId: string;
  startTime: number;
  userId?: string;
  ip?: string;
}

class EnhancedLoggerService {
  private static instance: EnhancedLoggerService;
  private logger: winston.Logger;
  private requestContextMap: Map<string, RequestLogContext>;

  private constructor() {
    this.requestContextMap = new Map();
    this.logger = this.initializeLogger();
  }

  public static getInstance(): EnhancedLoggerService {
    if (!EnhancedLoggerService.instance) {
      EnhancedLoggerService.instance = new EnhancedLoggerService();
    }
    return EnhancedLoggerService.instance;
  }

  private initializeLogger(): winston.Logger {
    const isProd = process.env.NODE_ENV === 'production';
    const logDir = isProd ? '/var/log/ipfs-store' : path.join(process.cwd(), 'logs');

    // Create custom format
    const customFormat = winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json()
    );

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
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.printf(({ timestamp, level, message, requestId, category, ...meta }) => {
              const metaStr = Object.keys(meta).length ? 
                '\n' + JSON.stringify(meta, null, 2) : '';
              const reqId = requestId ? ` [${requestId}]` : '';
              const cat = category ? ` [${category}]` : '';
              return `${timestamp} [${level.toUpperCase()}]${reqId}${cat}: ${message}${metaStr}`;
            })
          ),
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
  public initRequestContext(req: Request): string {
    const requestId = uuidv4();
    this.requestContextMap.set(requestId, {
      requestId,
      startTime: Date.now(),
      userId: (req as any).user?.id,
      ip: req.ip,
    });
    return requestId;
  }

  public clearRequestContext(requestId: string): void {
    this.requestContextMap.delete(requestId);
  }

  private getRequestContext(requestId: string): RequestLogContext | undefined {
    return this.requestContextMap.get(requestId);
  }

  // Logging methods with categories
  public logRequest(req: Request, res: Response, requestId: string): void {
    const context = this.getRequestContext(requestId);
    if (!context) return;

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

  public logSecurity(message: string, metadata: any = {}): void {
    this.logger.warn({
      message,
      category: LogCategory.SECURITY,
      ...metadata,
    });
  }

  public logPerformance(message: string, metadata: any = {}): void {
    this.logger.info({
      message,
      category: LogCategory.PERFORMANCE,
      ...metadata,
    });
  }

  // Standard logging methods with enhanced metadata
  public error(message: string, metadata: any = {}): void {
    this.logger.error({
      message,
      category: LogCategory.APPLICATION,
      ...metadata,
    });
  }

  public warn(message: string, metadata: any = {}): void {
    this.logger.warn({
      message,
      category: LogCategory.APPLICATION,
      ...metadata,
    });
  }

  public info(message: string, metadata: any = {}): void {
    this.logger.info({
      message,
      category: LogCategory.APPLICATION,
      ...metadata,
    });
  }

  public debug(message: string, metadata: any = {}): void {
    this.logger.debug({
      message,
      category: LogCategory.APPLICATION,
      ...metadata,
    });
  }

  public trace(message: string, metadata: any = {}): void {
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
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  defaultMeta: { service: 'nostr-ipfs-file-store' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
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
export const addRequestContext = (req: any, res: any, next: any) => {
  const requestId = req.headers['x-request-id'] || Math.random().toString(36).substring(7);
  req.requestId = requestId;
  logger.defaultMeta = { ...logger.defaultMeta, requestId };
  next();
};

export { logger };

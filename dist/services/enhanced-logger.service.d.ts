import winston from 'winston';
import 'winston-daily-rotate-file';
import { Request, Response } from 'express';
export declare enum LogCategory {
    SECURITY = "security",
    PERFORMANCE = "performance",
    APPLICATION = "application",
    REQUEST = "request",
    SYSTEM = "system"
}
declare class EnhancedLoggerService {
    private static instance;
    private logger;
    private requestContextMap;
    private constructor();
    static getInstance(): EnhancedLoggerService;
    private initializeLogger;
    initRequestContext(req: Request): string;
    clearRequestContext(requestId: string): void;
    private getRequestContext;
    logRequest(req: Request, res: Response, requestId: string): void;
    logSecurity(message: string, metadata?: any): void;
    logPerformance(message: string, metadata?: any): void;
    error(message: string, metadata?: any): void;
    warn(message: string, metadata?: any): void;
    info(message: string, metadata?: any): void;
    debug(message: string, metadata?: any): void;
    trace(message: string, metadata?: any): void;
}
export declare const enhancedLogger: EnhancedLoggerService;
declare const logger: winston.Logger;
export declare const addRequestContext: (req: any, res: any, next: any) => void;
export { logger };

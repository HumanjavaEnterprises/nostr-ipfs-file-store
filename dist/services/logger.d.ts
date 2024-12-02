import { Request, Response } from 'express';
export declare enum SecurityEventType {
    RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED",
    INVALID_FILE_TYPE = "INVALID_FILE_TYPE",
    FILE_TOO_LARGE = "FILE_TOO_LARGE",
    MALFORMED_REQUEST = "MALFORMED_REQUEST",
    UNAUTHORIZED_ACCESS = "UNAUTHORIZED_ACCESS",
    IPFS_ERROR = "IPFS_ERROR"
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
declare class LoggerService {
    private static instance;
    private logger;
    private constructor();
    static getInstance(): LoggerService;
    logSecurityEvent(event: SecurityEvent): void;
    logError(error: Error, req?: Request): void;
    logInfo(message: string, data?: any): void;
    logHttp(req: Request, res: Response, responseTime: number): void;
    debug(message: string, ...args: any[]): void;
    info(message: string, ...args: any[]): void;
    warn(message: string, ...args: any[]): void;
    error(message: string, ...args: any[]): void;
}
export declare const logger: LoggerService;
export {};

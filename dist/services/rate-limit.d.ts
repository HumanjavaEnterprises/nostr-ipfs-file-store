import { Request, Response, NextFunction } from 'express';
interface RateLimitConfig {
    windowMs: number;
    max: number;
    message?: string;
    statusCode?: number;
    keyGenerator?: (req: Request) => string;
    skip?: (req: Request) => boolean;
    handler?: (req: Request, res: Response) => void;
}
export declare class RateLimitService {
    private store;
    private config;
    constructor(config: RateLimitConfig);
    private cleanup;
    private isRateLimited;
    middleware(): (req: Request, res: Response, next: NextFunction) => void;
    getRateLimitInfo(key: string): {
        remaining: number;
        reset: number;
        limit: number;
    };
}
export {};

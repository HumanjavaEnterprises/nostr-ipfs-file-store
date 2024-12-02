import { Request, Response, NextFunction } from 'express';
export declare const updateRateLimiter: import("express-rate-limit").RateLimitRequestHandler;
export declare const validateUpdateRequest: (req: Request, res: Response, next: NextFunction) => Promise<void>;
export declare const errorHandler: (err: Error, req: Request, res: Response, next: NextFunction) => void;

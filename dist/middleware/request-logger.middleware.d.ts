import { Request, Response, NextFunction } from 'express';
declare global {
    namespace Express {
        interface Request {
            requestId?: string;
            requestStartTime?: number;
        }
    }
}
export declare const requestLoggerMiddleware: (req: Request, res: Response, next: NextFunction) => void;

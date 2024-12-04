import { Request, Response, NextFunction } from 'express';
export declare class AuthMiddleware {
    private static instance;
    private trustedNpubs;
    private lastFileCheck;
    private readonly FILE_CHECK_INTERVAL;
    private constructor();
    static getInstance(): AuthMiddleware;
    private loadTrustedNpubs;
    private checkMaiqrAPI;
    private checkLocalAuth;
    authorize(req: Request, res: Response, next: NextFunction): Promise<void>;
}

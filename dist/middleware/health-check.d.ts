import { Request, Response, NextFunction } from 'express';
export declare const healthCheck: (req: Request, res: Response, next: NextFunction) => Promise<void>;

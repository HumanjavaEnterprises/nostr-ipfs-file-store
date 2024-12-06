import { Request, Response, NextFunction } from 'express';
import { MulterError } from 'multer';
export declare const errorHandler: (err: Error | MulterError, req: Request, res: Response, next: NextFunction) => Response<any, Record<string, any>> | undefined;

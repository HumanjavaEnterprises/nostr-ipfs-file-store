import { Request } from 'express';
import multer from 'multer';
import { FileFilterCallback } from 'multer';
export declare class FileValidationMiddleware {
    private static instance;
    private allowedTypes;
    private constructor();
    static getInstance(): FileValidationMiddleware;
    private initializeAllowedTypes;
    fileFilter(): (req: Request, file: Express.Multer.File, cb: FileFilterCallback) => void;
    getFileSizeLimit(mimetype: string): number;
    getMulterConfig(): multer.Options;
}

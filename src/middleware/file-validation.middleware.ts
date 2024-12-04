import { Request } from 'express';
import multer from 'multer';
import { FileFilterCallback } from 'multer';

interface FileTypeConfig {
    mimeType: string;
    maxSize: number;
}

export class FileValidationMiddleware {
    private static instance: FileValidationMiddleware;
    private allowedTypes: Map<string, number>;

    private constructor() {
        this.allowedTypes = new Map();
        this.initializeAllowedTypes();
    }

    public static getInstance(): FileValidationMiddleware {
        if (!FileValidationMiddleware.instance) {
            FileValidationMiddleware.instance = new FileValidationMiddleware();
        }
        return FileValidationMiddleware.instance;
    }

    private initializeAllowedTypes(): void {
        const allowedTypesStr = process.env.ALLOWED_FILE_TYPES || '';
        const maxJsonSize = parseInt(process.env.MAX_JSON_SIZE || '1048576');
        const maxImageSize = parseInt(process.env.MAX_IMAGE_SIZE || '5242880');

        allowedTypesStr.split(',').forEach(type => {
            if (type === 'application/json') {
                this.allowedTypes.set(type, maxJsonSize);
            } else if (type.startsWith('image/')) {
                this.allowedTypes.set(type, maxImageSize);
            }
        });
    }

    public fileFilter(): (req: Request, file: Express.Multer.File, cb: FileFilterCallback) => void {
        return (req: Request, file: Express.Multer.File, cb: FileFilterCallback) => {
            if (!this.allowedTypes.has(file.mimetype)) {
                cb(new Error(`File type ${file.mimetype} is not allowed. Allowed types: ${Array.from(this.allowedTypes.keys()).join(', ')}`));
                return;
            }

            cb(null, true);
        };
    }

    public getFileSizeLimit(mimetype: string): number {
        return this.allowedTypes.get(mimetype) || 0;
    }

    public getMulterConfig(): multer.Options {
        return {
            storage: multer.memoryStorage(),
            fileFilter: this.fileFilter(),
            limits: {
                fileSize: Math.max(...Array.from(this.allowedTypes.values())), // Use largest allowed size as global limit
            }
        };
    }
}

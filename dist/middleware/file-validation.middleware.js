import multer from 'multer';
export class FileValidationMiddleware {
    static instance;
    allowedTypes;
    constructor() {
        this.allowedTypes = new Map();
        this.initializeAllowedTypes();
    }
    static getInstance() {
        if (!FileValidationMiddleware.instance) {
            FileValidationMiddleware.instance = new FileValidationMiddleware();
        }
        return FileValidationMiddleware.instance;
    }
    initializeAllowedTypes() {
        const allowedTypesStr = process.env.ALLOWED_FILE_TYPES || '';
        const maxJsonSize = parseInt(process.env.MAX_JSON_SIZE || '1048576');
        const maxImageSize = parseInt(process.env.MAX_IMAGE_SIZE || '5242880');
        allowedTypesStr.split(',').forEach(type => {
            if (type === 'application/json') {
                this.allowedTypes.set(type, maxJsonSize);
            }
            else if (type.startsWith('image/')) {
                this.allowedTypes.set(type, maxImageSize);
            }
        });
    }
    fileFilter() {
        return (req, file, cb) => {
            if (!this.allowedTypes.has(file.mimetype)) {
                cb(new Error(`File type ${file.mimetype} is not allowed. Allowed types: ${Array.from(this.allowedTypes.keys()).join(', ')}`));
                return;
            }
            cb(null, true);
        };
    }
    getFileSizeLimit(mimetype) {
        return this.allowedTypes.get(mimetype) || 0;
    }
    getMulterConfig() {
        return {
            storage: multer.memoryStorage(),
            fileFilter: this.fileFilter(),
            limits: {
                fileSize: Math.max(...Array.from(this.allowedTypes.values())), // Use largest allowed size as global limit
            }
        };
    }
}
//# sourceMappingURL=file-validation.middleware.js.map
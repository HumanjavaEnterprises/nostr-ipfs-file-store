import multer from 'multer';
// Configure multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB limit
    }
});
// Export middleware that handles single file uploads
export const fileUploadMiddleware = upload.single('file');
//# sourceMappingURL=file-upload.js.map
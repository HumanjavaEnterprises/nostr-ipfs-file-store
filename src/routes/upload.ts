import { Router, Request, Response } from 'express';
import multer from 'multer';
import { AuthMiddleware } from '../middleware/auth.middleware.js';
import { FileValidationMiddleware } from '../middleware/file-validation.middleware.js';
import { validateMagicBytes } from '../config/security.config.js';
import { IPFSService } from '../services/ipfs.js';

const router = Router();
const authMiddleware = AuthMiddleware.getInstance();
const fileValidation = FileValidationMiddleware.getInstance();
const upload = multer(fileValidation.getMulterConfig());

router.post('/upload', 
    (req: Request, res: Response, next) => authMiddleware.authorize(req, res, next),
    upload.single('file'),
    async (req: Request, res: Response) => {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            // Additional size check based on specific file type
            const sizeLimit = fileValidation.getFileSizeLimit(req.file.mimetype);
            if (req.file.size > sizeLimit) {
                return res.status(400).json({
                    error: `File size exceeds limit for ${req.file.mimetype}. Maximum size: ${sizeLimit} bytes`
                });
            }

            // Validate magic bytes match the declared MIME type
            if (!validateMagicBytes(req.file.buffer, req.file.mimetype)) {
                return res.status(415).json({
                    error: `File content does not match declared type ${req.file.mimetype}`
                });
            }

            const ipfsService = await IPFSService.getInstance();
            // Upload to IPFS
            const result = await ipfsService.uploadFile(req.file.buffer, {
                filename: req.file.originalname,
                pin: true
            });

            res.json({
                success: true,
                cid: result.cid,
                size: result.size,
                type: req.file.mimetype,
                filename: req.file.originalname
            });
        } catch (error) {
            console.error('Upload error:', error);
            if (error instanceof multer.MulterError) {
                res.status(400).json({ error: error.message });
            } else {
                res.status(500).json({ error: 'Failed to upload file to IPFS' });
            }
        }
    }
);

export default router;

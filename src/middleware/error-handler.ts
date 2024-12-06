import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';
import { MulterError } from 'multer';

export const errorHandler = (err: Error | MulterError, req: Request, res: Response, next: NextFunction) => {
  logger.error('Unhandled error:', err);
  
  // Handle multer errors
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File too large. Maximum size is 10MB'
      });
    }
    return res.status(400).json({
      error: 'File upload error'
    });
  }

  // Handle other errors
  res.status(500).json({
    error: 'Internal server error'
  });
};

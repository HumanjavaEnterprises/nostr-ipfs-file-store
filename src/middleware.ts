import { Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as z from 'zod';
import { updateRequestSchema } from './schemas.js';
import { logger } from './services/logger.js';

// Rate limiter for profile updates
export const updateRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: 'Too many update requests from this IP, please try again after 15 minutes'
});

// Validate update request middleware
export const validateUpdateRequest = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = updateRequestSchema.parse(req.body);
    req.body = validatedData;
    next();
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.errors });
    } else {
      next(error);
    }
  }
};

// Error handling middleware
export const errorHandler = (err: Error, req: Request, res: Response, next: NextFunction) => {
  logger.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
};

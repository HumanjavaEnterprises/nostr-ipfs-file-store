import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { updateRequestSchema } from './schemas.js';
// Rate limiting middleware
export const updateRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // Limit each IP to 5 requests per windowMs
    message: 'Too many profile updates, please try again later',
    standardHeaders: true,
    legacyHeaders: false,
});
// Validation middleware
export const validateUpdateRequest = async (req, res, next) => {
    try {
        const validatedData = await updateRequestSchema.parseAsync(req.body);
        req.body = validatedData;
        next();
    }
    catch (error) {
        if (error instanceof ZodError) {
            res.status(400).json({
                status: 'error',
                message: 'Validation failed',
                errors: error.errors.map(err => ({
                    field: err.path.join('.'),
                    message: err.message
                }))
            });
        }
        else {
            next(error);
        }
    }
};
// Error handling middleware
export const errorHandler = (err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({
        status: 'error',
        message: process.env.NODE_ENV === 'production'
            ? 'An unexpected error occurred'
            : err.message
    });
};

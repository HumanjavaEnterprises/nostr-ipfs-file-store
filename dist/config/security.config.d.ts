import { Express } from 'express';
/**
 * Validate that a file buffer's magic bytes match the declared MIME type.
 * Returns true for MIME types without known signatures (allowlist approach).
 */
export declare function validateMagicBytes(buffer: Buffer, mimeType: string): boolean;
export declare const configureSecurityMiddleware: (app: Express) => void;
export default configureSecurityMiddleware;

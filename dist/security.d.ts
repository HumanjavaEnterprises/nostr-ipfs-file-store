import type { Request, Response, NextFunction, RequestHandler } from 'express';
/** Maximum size of an uploaded file, over HTTP or WebSocket. */
export declare const MAX_FILE_SIZE: number;
export declare const DEFAULT_ALLOWED_TYPES: string[];
/** Detect a file type from its content. Returns null when no known signature matches. */
export declare function detectFileType(buffer: Buffer): string | null;
/** Allowed upload types from ALLOWED_FILE_TYPES (comma separated), or the defaults. */
export declare function getAllowedTypes(): string[];
/** Returns the detected type when the content is an allowed type, otherwise null. */
export declare function checkFileContent(buffer: Buffer): string | null;
/** True when the string parses as a CIDv0 or CIDv1. */
export declare function isValidCid(value: unknown): value is string;
/**
 * Origin policy shared by HTTP CORS and the WebSocket handshake.
 * No Origin header (curl, server to server) is allowed. With ALLOWED_ORIGINS set, only
 * those origins are allowed. Without it, only the server's own origin is allowed.
 */
export declare function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean;
export declare function corsMiddleware(): RequestHandler;
export declare function helmetMiddleware(): RequestHandler;
/** General limit for all HTTP routes, plus a tighter limit for uploads. */
export declare function rateLimiters(): {
    api: RequestHandler;
    upload: RequestHandler;
};
/** WebSocket limits. maxPayload leaves room for base64 (4/3) and the JSON envelope. */
export declare function wsLimits(): {
    maxPayload: number;
    maxMessages: number;
    windowMs: number;
};
/** Rejects uploads whose content is not an allowed type, with 415. */
export declare function requireAllowedContent(req: Request, res: Response, next: NextFunction): void;

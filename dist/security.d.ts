import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { IncomingMessage } from 'http';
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
/** Normalise an origin with the URL parser (lower case host, no trailing slash). */
export declare function normalizeOrigin(value: string): string | null;
/** Parsed ALLOWED_ORIGINS. Invalid entries are ignored with a warning. */
export declare function allowedOrigins(): string[];
/**
 * Origin policy shared by HTTP CORS, state changing requests and the WebSocket handshake.
 * No Origin header (curl, server to server) is allowed. With ALLOWED_ORIGINS set, only
 * those origins are allowed. Without it, only the server's own origin (scheme and host).
 */
export declare function isOriginAllowed(origin: string | undefined, host: string | undefined, protocol?: string): boolean;
export declare class InvalidTrustProxyError extends Error {
    constructor();
}
type TrustFn = (addr: string, i: number) => boolean;
/** Parse a TRUST_PROXY value. Throws InvalidTrustProxyError for values proxy-addr rejects. */
export declare function parseTrustProxy(raw: string | undefined): TrustFn;
/** Express style trust proxy function from TRUST_PROXY, compiled once and reused. */
export declare function trustProxyFn(): TrustFn;
/** Client IP for a raw request, using the same rules as Express req.ip. */
export declare function clientIp(req: IncomingMessage): string;
/** Scheme of a raw request. X-Forwarded-Proto counts only when the direct peer is trusted. */
export declare function requestProtocol(req: IncomingMessage): string;
/** Fixed window counter per key, shared by HTTP and WebSocket uploads. */
export declare class WindowCounter {
    private limit;
    private windowMs;
    private hits;
    constructor(limit: number, windowMs: number);
    /** Records a hit; returns false when the key is over the limit. */
    hit(key: string): boolean;
}
export declare function getUploadCounter(): WindowCounter;
/** 403 for state changing requests whose Origin is present and not allowed. Runs before multer. */
export declare function rejectForeignOrigin(req: Request, res: Response, next: NextFunction): void;
export declare function corsMiddleware(): RequestHandler;
export declare function helmetMiddleware(): RequestHandler;
/** General limit for all HTTP routes. */
export declare function apiRateLimiter(): RequestHandler;
/** Upload limit per client IP, shared with WebSocket uploads. */
export declare function uploadRateLimiter(req: Request, res: Response, next: NextFunction): void;
/** WebSocket limits. maxPayload leaves room for base64 (4/3) and the JSON envelope. */
export declare function wsLimits(): {
    maxPayload: number;
    maxMessages: number;
    windowMs: number;
    maxPerIp: number;
    maxTotal: number;
};
/** Rejects uploads whose content is not an allowed type, with 415. */
export declare function requireAllowedContent(req: Request, res: Response, next: NextFunction): void;
export {};

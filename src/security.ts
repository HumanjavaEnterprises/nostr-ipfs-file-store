import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { IncomingMessage } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { CID } from 'multiformats/cid';

/** Maximum size of an uploaded file, over HTTP or WebSocket. */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

/**
 * Magic byte signatures, checked against the start of the file content.
 * A file is identified by what it contains, never by the declared mimetype.
 */
const SIGNATURES: Array<{ type: string; offset: number; bytes: number[] }[]> = [
  [{ type: 'image/jpeg', offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  [{ type: 'image/png', offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
  [{ type: 'image/gif', offset: 0, bytes: [0x47, 0x49, 0x46, 0x38] }],
  [
    { type: 'image/webp', offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF
    { type: 'image/webp', offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] }, // WEBP
  ],
  [{ type: 'application/pdf', offset: 0, bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }],
];

export const DEFAULT_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];

/** Detect a file type from its content. Returns null when no known signature matches. */
export function detectFileType(buffer: Buffer): string | null {
  for (const parts of SIGNATURES) {
    const ok = parts.every(({ offset, bytes }) =>
      buffer.length >= offset + bytes.length && bytes.every((b, i) => buffer[offset + i] === b)
    );
    if (ok) return parts[0].type;
  }
  return null;
}

/** Allowed upload types from ALLOWED_FILE_TYPES (comma separated), or the defaults. */
export function getAllowedTypes(): string[] {
  const raw = process.env.ALLOWED_FILE_TYPES;
  if (!raw || !raw.trim()) return DEFAULT_ALLOWED_TYPES;
  return raw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}

/** Returns the detected type when the content is an allowed type, otherwise null. */
export function checkFileContent(buffer: Buffer): string | null {
  const detected = detectFileType(buffer);
  return detected && getAllowedTypes().includes(detected) ? detected : null;
}

/** True when the string parses as a CIDv0 or CIDv1. */
export function isValidCid(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return false;
  if (!/^[A-Za-z0-9]+$/.test(value)) return false;
  try {
    CID.parse(value);
    return true;
  } catch {
    return false;
  }
}

function envInt(name: string, fallback: number): number {
  const n = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function allowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
}

/**
 * Origin policy shared by HTTP CORS and the WebSocket handshake.
 * No Origin header (curl, server to server) is allowed. With ALLOWED_ORIGINS set, only
 * those origins are allowed. Without it, only the server's own origin is allowed.
 */
export function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  const list = allowedOrigins();
  if (list.length > 0) return list.includes(origin);
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function corsMiddleware(): RequestHandler {
  return cors((req: IncomingMessage, cb: (err: Error | null, options?: cors.CorsOptions) => void) => {
    const allowed = isOriginAllowed(req.headers.origin, req.headers.host);
    cb(null, { origin: allowed ? req.headers.origin ?? false : false });
  }) as RequestHandler;
}

export function helmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // The bundled static pages use inline scripts and two CDN scripts.
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com', 'https://unpkg.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }) as RequestHandler;
}

function tooMany(_req: Request, res: Response): void {
  res.status(429).json({ error: 'Too many requests, please try again later' });
}

/** General limit for all HTTP routes, plus a tighter limit for uploads. */
export function rateLimiters(): { api: RequestHandler; upload: RequestHandler } {
  const windowMs = envInt('RATE_LIMIT_WINDOW_MS', 60_000);
  return {
    api: rateLimit({
      windowMs,
      limit: envInt('RATE_LIMIT_MAX', 100),
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: tooMany,
    }),
    upload: rateLimit({
      windowMs,
      limit: envInt('UPLOAD_RATE_LIMIT_MAX', 20),
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: tooMany,
    }),
  };
}

/** WebSocket limits. maxPayload leaves room for base64 (4/3) and the JSON envelope. */
export function wsLimits(): { maxPayload: number; maxMessages: number; windowMs: number } {
  return {
    maxPayload: Math.ceil((MAX_FILE_SIZE * 4) / 3) + 64 * 1024,
    maxMessages: envInt('WS_MAX_MESSAGES_PER_MINUTE', 30),
    windowMs: 60_000,
  };
}

/** Rejects uploads whose content is not an allowed type, with 415. */
export function requireAllowedContent(req: Request, res: Response, next: NextFunction): void {
  if (req.file && !checkFileContent(req.file.buffer)) {
    res.status(415).json({ error: 'Unsupported file type', allowed: getAllowedTypes() });
    return;
  }
  next();
}

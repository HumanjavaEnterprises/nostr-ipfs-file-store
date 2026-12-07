import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { IncomingMessage } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { CID } from 'multiformats/cid';
import proxyaddr from 'proxy-addr';
import { logger } from './utils/logger.js';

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

let originsCache: { raw: string; list: string[] } | null = null;

/** Normalise an origin with the URL parser (lower case host, no trailing slash). */
export function normalizeOrigin(value: string): string | null {
  try {
    const o = new URL(value).origin;
    return o === 'null' ? null : o;
  } catch {
    return null;
  }
}

/** Parsed ALLOWED_ORIGINS. Invalid entries are ignored with a warning. */
export function allowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS ?? '';
  if (originsCache?.raw === raw) return originsCache.list;
  const list: string[] = [];
  for (const entry of raw.split(',').map((o) => o.trim()).filter(Boolean)) {
    const o = normalizeOrigin(entry);
    if (o) list.push(o);
    else logger.warn(`ALLOWED_ORIGINS: ignoring invalid entry "${entry.slice(0, 100)}"`);
  }
  originsCache = { raw, list };
  return list;
}

/**
 * Origin policy shared by HTTP CORS, state changing requests and the WebSocket handshake.
 * No Origin header (curl, server to server) is allowed. With ALLOWED_ORIGINS set, only
 * those origins are allowed. Without it, only the server's own origin (scheme and host).
 */
export function isOriginAllowed(origin: string | undefined, host: string | undefined, protocol = 'http'): boolean {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  const list = allowedOrigins();
  if (list.length > 0) return list.includes(normalized);
  if (!host) return false;
  return normalized === normalizeOrigin(`${protocol}://${host}`);
}

export class InvalidTrustProxyError extends Error {
  constructor() {
    super('invalid TRUST_PROXY value');
    this.name = 'InvalidTrustProxyError';
  }
}

type TrustFn = (addr: string, i: number) => boolean;
let trustCache: { raw: string; fn: TrustFn } | null = null;

/** Parse a TRUST_PROXY value. Throws InvalidTrustProxyError for values proxy-addr rejects. */
export function parseTrustProxy(raw: string | undefined): TrustFn {
  const v = (raw ?? '').trim();
  const lower = v.toLowerCase();
  if (['', 'false', '0', 'no'].includes(lower)) return () => false;
  if (['true', 'yes', '1'].includes(lower)) return () => true;
  if (/^\d+$/.test(v)) {
    const hops = parseInt(v, 10);
    return (_a, i) => i < hops;
  }
  try {
    return proxyaddr.compile(v.split(',').map((x) => x.trim()));
  } catch {
    throw new InvalidTrustProxyError();
  }
}

/** Express style trust proxy function from TRUST_PROXY, compiled once and reused. */
export function trustProxyFn(): TrustFn {
  const raw = process.env.TRUST_PROXY ?? '';
  if (trustCache?.raw !== raw) trustCache = { raw, fn: parseTrustProxy(raw) };
  return trustCache.fn;
}

/** Client IP for a raw request, using the same rules as Express req.ip. */
export function clientIp(req: IncomingMessage): string {
  return proxyaddr(req as never, trustProxyFn());
}

/** Scheme of a raw request. X-Forwarded-Proto counts only when the direct peer is trusted. */
export function requestProtocol(req: IncomingMessage): string {
  const encrypted = (req.socket as { encrypted?: boolean }).encrypted;
  let proto = encrypted ? 'https' : 'http';
  const fwd = req.headers['x-forwarded-proto'];
  const peer = req.socket.remoteAddress ?? '';
  if (typeof fwd === 'string' && fwd && trustProxyFn()(peer, 0)) {
    proto = fwd.split(',')[0].trim().toLowerCase();
  }
  return proto;
}

/** Fixed window counter per key, shared by HTTP and WebSocket uploads. */
export class WindowCounter {
  private hits = new Map<string, { start: number; count: number }>();
  constructor(private limit: number, private windowMs: number) {}
  /** Records a hit; returns false when the key is over the limit. */
  hit(key: string): boolean {
    const now = Date.now();
    let e = this.hits.get(key);
    if (!e || now - e.start >= this.windowMs) {
      e = { start: now, count: 0 };
      this.hits.set(key, e);
      if (this.hits.size > 10000) {
        for (const [k, v] of this.hits) if (now - v.start >= this.windowMs) this.hits.delete(k);
      }
    }
    e.count++;
    return e.count <= this.limit;
  }
}

let uploadCounter: WindowCounter | null = null;
export function getUploadCounter(): WindowCounter {
  if (!uploadCounter) {
    uploadCounter = new WindowCounter(envInt('UPLOAD_RATE_LIMIT_MAX', 20), envInt('RATE_LIMIT_WINDOW_MS', 60_000));
  }
  return uploadCounter;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 403 for state changing requests whose Origin is present and not allowed. Runs before multer. */
export function rejectForeignOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!SAFE_METHODS.has(req.method) && !isOriginAllowed(req.headers.origin, req.headers.host, req.protocol)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  next();
}

export function corsMiddleware(): RequestHandler {
  return cors((req: IncomingMessage, cb: (err: Error | null, options?: cors.CorsOptions) => void) => {
    const allowed = isOriginAllowed(req.headers.origin, req.headers.host, (req as Request).protocol);
    cb(null, { origin: allowed ? req.headers.origin ?? false : false });
  }) as RequestHandler;
}

export function helmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // The bundled page (dist/public/index.html) loads only its own scripts; its icons
        // come from Font Awesome on cdnjs.
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
        fontSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        // Not forced: the server is often reached over plain HTTP on a local network.
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }) as RequestHandler;
}

function tooMany(_req: Request, res: Response): void {
  res.status(429).json({ error: 'Too many requests, please try again later' });
}

/** General limit for all HTTP routes. */
export function apiRateLimiter(): RequestHandler {
  return rateLimit({
    windowMs: envInt('RATE_LIMIT_WINDOW_MS', 60_000),
    limit: envInt('RATE_LIMIT_MAX', 100),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooMany,
    validate: { xForwardedForHeader: false },
  });
}

/** Upload limit per client IP, shared with WebSocket uploads. */
export function uploadRateLimiter(req: Request, res: Response, next: NextFunction): void {
  if (!getUploadCounter().hit(req.ip ?? 'unknown')) return tooMany(req, res);
  next();
}

/** WebSocket limits. maxPayload leaves room for base64 (4/3) and the JSON envelope. */
export function wsLimits(): {
  maxPayload: number; maxMessages: number; windowMs: number; maxPerIp: number; maxTotal: number;
} {
  return {
    maxPerIp: envInt('WS_MAX_CONNECTIONS_PER_IP', 5),
    maxTotal: envInt('WS_MAX_CONNECTIONS', 200),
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

import { Request, Response, NextFunction } from 'express';

interface RateLimit {
  count: number;
  firstRequest: number;
  lastRequest: number;
}

interface RateLimitConfig {
  windowMs: number;      // Time window in milliseconds
  max: number;           // Max requests per window
  message?: string;      // Error message
  statusCode?: number;   // Error status code
  keyGenerator?: (req: Request) => string; // Custom key generator
  skip?: (req: Request) => boolean;        // Skip rate limiting for certain requests
  handler?: (req: Request, res: Response) => void; // Custom error handler
}

export class RateLimitService {
  private store: Map<string, RateLimit>;
  private config: Required<RateLimitConfig>;

  constructor(config: RateLimitConfig) {
    this.store = new Map();
    this.config = {
      windowMs: config.windowMs || 15 * 60 * 1000, // Default 15 minutes
      max: config.max || 100,                      // Default 100 requests per window
      message: config.message || 'Too many requests, please try again later.',
      statusCode: config.statusCode || 429,
      keyGenerator: config.keyGenerator || ((req: Request) => {
        // Default to IP + pubkey if available
        const pubkey = req.headers['x-nostr-pubkey'];
        return `${req.ip}-${pubkey || ''}`;
      }),
      skip: config.skip || (() => false),
      handler: config.handler || ((req: Request, res: Response) => {
        res.status(this.config.statusCode).json({
          error: this.config.message
        });
      })
    };

    // Cleanup old entries periodically
    setInterval(() => this.cleanup(), this.config.windowMs);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, limit] of this.store.entries()) {
      if (now - limit.firstRequest > this.config.windowMs) {
        this.store.delete(key);
      }
    }
  }

  private isRateLimited(key: string): boolean {
    const now = Date.now();
    const rateLimit = this.store.get(key);

    if (!rateLimit) {
      // First request
      this.store.set(key, {
        count: 1,
        firstRequest: now,
        lastRequest: now
      });
      return false;
    }

    // Check if window has expired
    if (now - rateLimit.firstRequest > this.config.windowMs) {
      // Reset for new window
      this.store.set(key, {
        count: 1,
        firstRequest: now,
        lastRequest: now
      });
      return false;
    }

    // Increment counter
    rateLimit.count += 1;
    rateLimit.lastRequest = now;
    this.store.set(key, rateLimit);

    return rateLimit.count > this.config.max;
  }

  public middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (this.config.skip(req)) {
        return next();
      }

      const key = this.config.keyGenerator(req);
      
      if (this.isRateLimited(key)) {
        return this.config.handler(req, res);
      }

      // Add rate limit info to response headers
      const rateLimit = this.store.get(key);
      if (rateLimit) {
        res.setHeader('X-RateLimit-Limit', this.config.max);
        res.setHeader('X-RateLimit-Remaining', Math.max(0, this.config.max - rateLimit.count));
        res.setHeader('X-RateLimit-Reset', new Date(rateLimit.firstRequest + this.config.windowMs).getTime() / 1000);
      }

      next();
    };
  }

  // Helper method to get current rate limit info for a key
  public getRateLimitInfo(key: string) {
    const rateLimit = this.store.get(key);
    if (!rateLimit) {
      return {
        remaining: this.config.max,
        reset: Date.now() + this.config.windowMs,
        limit: this.config.max
      };
    }

    return {
      remaining: Math.max(0, this.config.max - rateLimit.count),
      reset: rateLimit.firstRequest + this.config.windowMs,
      limit: this.config.max
    };
  }
}

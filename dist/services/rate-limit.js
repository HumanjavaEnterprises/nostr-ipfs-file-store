export class RateLimitService {
    store;
    config;
    constructor(config) {
        this.store = new Map();
        this.config = {
            windowMs: config.windowMs || 15 * 60 * 1000, // Default 15 minutes
            max: config.max || 100, // Default 100 requests per window
            message: config.message || 'Too many requests, please try again later.',
            statusCode: config.statusCode || 429,
            keyGenerator: config.keyGenerator || ((req) => {
                // Default to IP + pubkey if available
                const pubkey = req.headers['x-nostr-pubkey'];
                return `${req.ip}-${pubkey || ''}`;
            }),
            skip: config.skip || (() => false),
            handler: config.handler || ((req, res) => {
                res.status(this.config.statusCode).json({
                    error: this.config.message
                });
            })
        };
        // Cleanup old entries periodically
        setInterval(() => this.cleanup(), this.config.windowMs);
    }
    cleanup() {
        const now = Date.now();
        for (const [key, limit] of this.store.entries()) {
            if (now - limit.firstRequest > this.config.windowMs) {
                this.store.delete(key);
            }
        }
    }
    isRateLimited(key) {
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
    middleware() {
        return (req, res, next) => {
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
    getRateLimitInfo(key) {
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
//# sourceMappingURL=rate-limit.js.map
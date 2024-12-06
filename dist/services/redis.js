import { Redis } from 'ioredis';
import { logger } from './logger.js';
export class RedisService {
    static instance = null;
    client;
    ready = false;
    constructor() {
        this.client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
        this.setupEventHandlers();
    }
    setupEventHandlers() {
        this.client.on('connect', () => {
            logger.info('Redis client connected');
        });
        this.client.on('ready', () => {
            this.ready = true;
            logger.info('Redis client ready');
        });
        this.client.on('error', (error) => {
            this.ready = false;
            logger.error('Redis client error:', error);
        });
        this.client.on('close', () => {
            this.ready = false;
            logger.info('Redis client connection closed');
        });
        this.client.on('reconnecting', () => {
            logger.info('Redis client reconnecting');
        });
    }
    async waitForReady(timeoutMs = 30000) {
        if (this.ready)
            return true;
        return new Promise((resolve) => {
            const timeout = setTimeout(() => {
                resolve(false);
            }, timeoutMs);
            this.client.once('ready', () => {
                clearTimeout(timeout);
                resolve(true);
            });
        });
    }
    isReady() {
        return this.ready;
    }
    getClient() {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }
        return this.client;
    }
    async getInfo() {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }
        try {
            const info = await this.client.info();
            const infoObj = {};
            info.split('\r\n').forEach((line) => {
                if (line && !line.startsWith('#')) {
                    const [key, value] = line.split(':');
                    if (key && value) {
                        infoObj[key.trim()] = value.trim();
                    }
                }
            });
            return infoObj;
        }
        catch (error) {
            logger.error('Error getting Redis info:', error);
            throw error;
        }
    }
    async ping() {
        try {
            const result = await this.client.ping();
            return result === 'PONG';
        }
        catch (error) {
            logger.error('Redis ping failed:', error);
            return false;
        }
    }
    async getMemoryUsage() {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }
        const memoryInfo = await this.client.info('memory');
        return memoryInfo;
    }
    static getInstance() {
        if (!RedisService.instance) {
            RedisService.instance = new RedisService();
        }
        return RedisService.instance;
    }
}
//# sourceMappingURL=redis.js.map
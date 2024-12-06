import { Redis } from 'ioredis';
import type { Redis as RedisClient } from 'ioredis';
import { logger } from './logger.js';

export class RedisService {
    private static instance: RedisService | null = null;
    private client: RedisClient;
    private ready: boolean = false;

    private constructor() {
        this.client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
        this.setupEventHandlers();
    }

    private setupEventHandlers(): void {
        this.client.on('connect', () => {
            logger.info('Redis client connected');
        });

        this.client.on('ready', () => {
            this.ready = true;
            logger.info('Redis client ready');
        });

        this.client.on('error', (error: Error) => {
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

    public async waitForReady(timeoutMs: number = 30000): Promise<boolean> {
        if (this.ready) return true;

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

    public isReady(): boolean {
        return this.ready;
    }

    public getClient(): RedisClient {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }
        return this.client;
    }

    public async getInfo(): Promise<{ [key: string]: string }> {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }

        try {
            const info = await this.client.info();
            const infoObj: { [key: string]: string } = {};
            
            info.split('\r\n').forEach((line: string) => {
                if (line && !line.startsWith('#')) {
                    const [key, value] = line.split(':');
                    if (key && value) {
                        infoObj[key.trim()] = value.trim();
                    }
                }
            });

            return infoObj;
        } catch (error) {
            logger.error('Error getting Redis info:', error);
            throw error;
        }
    }

    public async ping(): Promise<boolean> {
        try {
            const result = await this.client.ping();
            return result === 'PONG';
        } catch (error) {
            logger.error('Redis ping failed:', error);
            return false;
        }
    }

    public async getMemoryUsage(): Promise<string> {
        if (!this.ready) {
            throw new Error('Redis client is not ready');
        }
        const memoryInfo = await this.client.info('memory');
        return memoryInfo;
    }

    public static getInstance(): RedisService {
        if (!RedisService.instance) {
            RedisService.instance = new RedisService();
        }
        return RedisService.instance;
    }
}

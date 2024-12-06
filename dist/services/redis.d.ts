import type { Redis as RedisClient } from 'ioredis';
export declare class RedisService {
    private static instance;
    private client;
    private ready;
    private constructor();
    private setupEventHandlers;
    waitForReady(timeoutMs?: number): Promise<boolean>;
    isReady(): boolean;
    getClient(): RedisClient;
    getInfo(): Promise<{
        [key: string]: string;
    }>;
    ping(): Promise<boolean>;
    getMemoryUsage(): Promise<string>;
    static getInstance(): RedisService;
}

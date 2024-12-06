export interface HealthStatus {
    status: 'healthy' | 'degraded' | 'unhealthy';
    timestamp: string;
    uptime: number;
    version: string;
    services: {
        ipfs: {
            connected: boolean;
            peers?: number;
            repoSize?: string;
        };
        redis: {
            connected: boolean;
            memoryUsage?: string;
        };
    };
    system: {
        memoryUsage: {
            total: number;
            free: number;
            usedPercent: number;
        };
        cpuLoad: number[];
        diskUsage: {
            total: number;
            free: number;
            usedPercent: number;
        };
    };
}
declare class HealthService {
    private readonly version;
    private ipfsService;
    private redisService;
    constructor();
    private initializeServices;
    getStatus(): Promise<HealthStatus>;
    private getIPFSStatus;
    private getRedisStatus;
    private getSystemStatus;
    private determineOverallStatus;
}
export declare const healthService: HealthService;
export {};

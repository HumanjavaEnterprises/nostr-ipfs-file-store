import { EventEmitter } from 'events';
export interface StorageMetrics {
    totalProfiles: number;
    totalStorageUsed: number;
    averageFileSize: number;
    filesPerProfile: number;
    activeProfiles24h: number;
    totalUploads24h: number;
    successfulUploads24h: number;
    failedUploads24h: number;
    ipfsGatewayLatency: number;
}
export interface RateLimitMetrics {
    uploadRateLimitHits: number;
    downloadRateLimitHits: number;
    apiRateLimitHits: number;
    bannedIPs: number;
}
export interface SystemMetrics {
    uptime: number;
    memoryUsage: number;
    cpuLoad: number;
    activeConnections: number;
    openFileDescriptors: number;
}
export interface MetricsSnapshot {
    timestamp: Date;
    storage: StorageMetrics;
    rateLimit: RateLimitMetrics;
    system: SystemMetrics;
}
declare class MetricsService extends EventEmitter {
    private static instance;
    private metricsHistory;
    private readonly maxHistoryLength;
    private currentMetrics;
    private constructor();
    static getInstance(): MetricsService;
    recordUpload(success: boolean, size: number, profileId: string): void;
    recordRateLimit(type: 'upload' | 'download' | 'api'): void;
    recordIPBan(ip: string): void;
    recordGatewayLatency(latencyMs: number): void;
    collectMetrics(): Promise<MetricsSnapshot>;
    private getTotalProfiles;
    private getTotalStorageUsed;
    private getAverageFileSize;
    private getFilesPerProfile;
    getMetricsHistory(minutes?: number): MetricsSnapshot[];
    private startPeriodicCollection;
}
export declare const metricsService: MetricsService;
export {};

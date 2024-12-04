export declare class ExpirationService {
    private static instance;
    private ipfsService;
    private cleanupInterval;
    private config;
    private constructor();
    static getInstance(): ExpirationService;
    initialize(): Promise<void>;
    private startCleanupSchedule;
    private cleanupExpiredFiles;
    stop(): void;
}

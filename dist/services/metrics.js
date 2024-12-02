import { EventEmitter } from 'events';
class MetricsService extends EventEmitter {
    constructor() {
        super();
        this.metricsHistory = [];
        this.maxHistoryLength = 1440; // Store 24 hours of minute-by-minute data
        // Counters for current period
        this.currentMetrics = {
            uploads: {
                total: 0,
                successful: 0,
                failed: 0
            },
            rateLimits: {
                upload: 0,
                download: 0,
                api: 0
            },
            activeProfiles: new Set(),
            latencyMeasurements: [],
            bannedIPs: new Set()
        };
        this.startPeriodicCollection();
    }
    static getInstance() {
        if (!MetricsService.instance) {
            MetricsService.instance = new MetricsService();
        }
        return MetricsService.instance;
    }
    // Record various events
    recordUpload(success, size, profileId) {
        this.currentMetrics.uploads.total++;
        if (success) {
            this.currentMetrics.uploads.successful++;
        }
        else {
            this.currentMetrics.uploads.failed++;
        }
        this.currentMetrics.activeProfiles.add(profileId);
    }
    recordRateLimit(type) {
        this.currentMetrics.rateLimits[type]++;
    }
    recordIPBan(ip) {
        this.currentMetrics.bannedIPs.add(ip);
    }
    recordGatewayLatency(latencyMs) {
        this.currentMetrics.latencyMeasurements.push(latencyMs);
    }
    // Get current metrics
    async collectMetrics() {
        const os = await import('os');
        const { default: si } = await import('systeminformation');
        // Get system metrics
        const cpuLoad = await si.currentLoad();
        const connections = await si.networkConnections();
        const memory = await si.mem();
        // Calculate average latency
        const avgLatency = this.currentMetrics.latencyMeasurements.length > 0
            ? this.currentMetrics.latencyMeasurements.reduce((a, b) => a + b, 0) / this.currentMetrics.latencyMeasurements.length
            : 0;
        const metrics = {
            timestamp: new Date(),
            storage: {
                totalProfiles: await this.getTotalProfiles(),
                totalStorageUsed: await this.getTotalStorageUsed(),
                averageFileSize: await this.getAverageFileSize(),
                filesPerProfile: await this.getFilesPerProfile(),
                activeProfiles24h: this.currentMetrics.activeProfiles.size,
                totalUploads24h: this.currentMetrics.uploads.total,
                successfulUploads24h: this.currentMetrics.uploads.successful,
                failedUploads24h: this.currentMetrics.uploads.failed,
                ipfsGatewayLatency: avgLatency
            },
            rateLimit: {
                uploadRateLimitHits: this.currentMetrics.rateLimits.upload,
                downloadRateLimitHits: this.currentMetrics.rateLimits.download,
                apiRateLimitHits: this.currentMetrics.rateLimits.api,
                bannedIPs: this.currentMetrics.bannedIPs.size
            },
            system: {
                uptime: process.uptime(),
                memoryUsage: memory.active,
                cpuLoad: cpuLoad.currentLoad ?? 0,
                activeConnections: connections.length ?? 0,
                openFileDescriptors: 0 // This will be updated when we find a reliable cross-platform way to get this
            }
        };
        // Store in history
        this.metricsHistory.push(metrics);
        if (this.metricsHistory.length > this.maxHistoryLength) {
            this.metricsHistory.shift();
        }
        return metrics;
    }
    // Helper methods to get storage metrics from database
    async getTotalProfiles() {
        // TODO: Implement with Supabase
        return 0;
    }
    async getTotalStorageUsed() {
        // TODO: Implement with IPFS node stats
        return 0;
    }
    async getAverageFileSize() {
        // TODO: Implement with database query
        return 0;
    }
    async getFilesPerProfile() {
        // TODO: Implement with database query
        return 0;
    }
    // Get historical metrics
    getMetricsHistory(minutes = 60) {
        const endIndex = this.metricsHistory.length;
        const startIndex = Math.max(0, endIndex - minutes);
        return this.metricsHistory.slice(startIndex, endIndex);
    }
    startPeriodicCollection() {
        // Collect metrics every minute
        setInterval(async () => {
            try {
                await this.collectMetrics();
                // Reset certain counters
                this.currentMetrics.latencyMeasurements = [];
            }
            catch (error) {
                console.error('Error collecting metrics:', error);
            }
        }, 60000);
        // Reset daily counters every 24 hours
        setInterval(() => {
            this.currentMetrics.uploads = { total: 0, successful: 0, failed: 0 };
            this.currentMetrics.activeProfiles.clear();
            this.currentMetrics.rateLimits = { upload: 0, download: 0, api: 0 };
        }, 24 * 60 * 60 * 1000);
    }
}
export const metricsService = MetricsService.getInstance();

import { EventEmitter } from 'events';

export interface StorageMetrics {
  totalProfiles: number;
  totalStorageUsed: number;  // in bytes
  averageFileSize: number;   // in bytes
  filesPerProfile: number;
  activeProfiles24h: number;
  totalUploads24h: number;
  successfulUploads24h: number;
  failedUploads24h: number;
  ipfsGatewayLatency: number;  // in ms
}

export interface RateLimitMetrics {
  uploadRateLimitHits: number;
  downloadRateLimitHits: number;
  apiRateLimitHits: number;
  bannedIPs: number;
}

export interface SystemMetrics {
  uptime: number;           // in seconds
  memoryUsage: number;      // in bytes
  cpuLoad: number;          // percentage
  activeConnections: number;
  openFileDescriptors: number;
}

export interface MetricsSnapshot {
  timestamp: Date;
  storage: StorageMetrics;
  rateLimit: RateLimitMetrics;
  system: SystemMetrics;
}

class MetricsService extends EventEmitter {
  private static instance: MetricsService;
  private metricsHistory: MetricsSnapshot[] = [];
  private readonly maxHistoryLength = 1440; // Store 24 hours of minute-by-minute data

  // Counters for current period
  private currentMetrics = {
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
    activeProfiles: new Set<string>(),
    latencyMeasurements: [] as number[],
    bannedIPs: new Set<string>()
  };

  private constructor() {
    super();
    this.startPeriodicCollection();
  }

  static getInstance(): MetricsService {
    if (!MetricsService.instance) {
      MetricsService.instance = new MetricsService();
    }
    return MetricsService.instance;
  }

  // Record various events
  recordUpload(success: boolean, size: number, profileId: string): void {
    this.currentMetrics.uploads.total++;
    if (success) {
      this.currentMetrics.uploads.successful++;
    } else {
      this.currentMetrics.uploads.failed++;
    }
    this.currentMetrics.activeProfiles.add(profileId);
  }

  recordRateLimit(type: 'upload' | 'download' | 'api'): void {
    this.currentMetrics.rateLimits[type]++;
  }

  recordIPBan(ip: string): void {
    this.currentMetrics.bannedIPs.add(ip);
  }

  recordGatewayLatency(latencyMs: number): void {
    this.currentMetrics.latencyMeasurements.push(latencyMs);
  }

  // Get current metrics
  async collectMetrics(): Promise<MetricsSnapshot> {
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

    const metrics: MetricsSnapshot = {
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
        openFileDescriptors: 0  // This will be updated when we find a reliable cross-platform way to get this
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
  private async getTotalProfiles(): Promise<number> {
    // TODO: Implement with Supabase
    return 0;
  }

  private async getTotalStorageUsed(): Promise<number> {
    // TODO: Implement with IPFS node stats
    return 0;
  }

  private async getAverageFileSize(): Promise<number> {
    // TODO: Implement with database query
    return 0;
  }

  private async getFilesPerProfile(): Promise<number> {
    // TODO: Implement with database query
    return 0;
  }

  // Get historical metrics
  getMetricsHistory(minutes: number = 60): MetricsSnapshot[] {
    const endIndex = this.metricsHistory.length;
    const startIndex = Math.max(0, endIndex - minutes);
    return this.metricsHistory.slice(startIndex, endIndex);
  }

  private startPeriodicCollection(): void {
    // Collect metrics every minute
    setInterval(async () => {
      try {
        await this.collectMetrics();
        // Reset certain counters
        this.currentMetrics.latencyMeasurements = [];
      } catch (error) {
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

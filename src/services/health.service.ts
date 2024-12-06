import { IPFSService } from './ipfs.js';
import { RedisService } from './redis.js';
import { logger } from './logger.js';
import os from 'os';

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

class HealthService {
  private readonly version: string;
  private ipfsService: IPFSService;
  private redisService: RedisService | null;

  constructor() {
    this.version = process.env.npm_package_version || '1.0.0';
    this.ipfsService = IPFSService.getInstance();
    this.redisService = null;
    this.initializeServices().catch(err => {
      logger.error('Error initializing services:', err);
    });
  }

  private async initializeServices(): Promise<void> {
    try {
      this.redisService = RedisService.getInstance();
      const isReady = await this.redisService?.waitForReady();
      if (!isReady) {
        logger.error('Redis service failed to initialize within timeout');
      }
    } catch (err) {
      logger.error('Error initializing Redis service:', err);
    }
  }

  async getStatus(): Promise<HealthStatus> {
    try {
      const [ipfsStatus, redisStatus] = await Promise.all([
        this.getIPFSStatus(),
        this.getRedisStatus()
      ]);

      const systemStatus = await this.getSystemStatus();

      const status = this.determineOverallStatus(ipfsStatus.connected, redisStatus.connected);

      return {
        status,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        version: this.version,
        services: {
          ipfs: ipfsStatus,
          redis: redisStatus
        },
        system: systemStatus
      };
    } catch (error) {
      logger.error('Error getting health status:', error);
      return {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        version: this.version,
        services: {
          ipfs: { connected: false },
          redis: { connected: false }
        },
        system: await this.getSystemStatus()
      };
    }
  }

  private async getIPFSStatus(): Promise<{ connected: boolean; peers?: number; repoSize?: string }> {
    try {
      const [stats, peers] = await Promise.all([
        this.ipfsService.getStats(),
        this.ipfsService.getPeerCount()
      ]);

      return {
        connected: true,
        peers,
        repoSize: `${stats.repoSize} / ${stats.storageMax}`
      };
    } catch (error) {
      logger.error('Error checking IPFS status:', error);
      return { connected: false };
    }
  }

  private async getRedisStatus(): Promise<{ connected: boolean; memoryUsage?: string }> {
    if (!this.redisService) {
      return { connected: false };
    }

    try {
      const info = await this.redisService.getInfo();
      return {
        connected: true,
        memoryUsage: info.used_memory_human
      };
    } catch (error) {
      logger.error('Error getting Redis status:', error);
      return { connected: false };
    }
  }

  private async getSystemStatus() {
    const memoryUsage = process.memoryUsage();
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const usedMemory = totalMemory - freeMemory;

    return {
      memoryUsage: {
        total: totalMemory,
        free: freeMemory,
        usedPercent: (usedMemory / totalMemory) * 100
      },
      cpuLoad: os.loadavg(),
      diskUsage: {
        total: 100, // Placeholder value
        free: 50,  // Placeholder value
        usedPercent: 50 // Placeholder value
      }
    };
  }

  private determineOverallStatus(
    ipfsStatus: boolean,
    redisStatus: boolean
  ): 'healthy' | 'degraded' | 'unhealthy' {
    if (!ipfsStatus || !redisStatus) {
      return 'unhealthy';
    }
    return 'healthy';
  }
}

export const healthService = new HealthService();

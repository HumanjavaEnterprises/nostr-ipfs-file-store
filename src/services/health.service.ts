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
  private ipfsService: Promise<IPFSService>;
  private redisService: Promise<RedisService>;

  constructor() {
    this.version = process.env.npm_package_version || '1.0.0';
    this.ipfsService = IPFSService.getInstance();
    this.redisService = RedisService.getInstance();
  }

  async getStatus(): Promise<HealthStatus> {
    try {
      const [ipfsStatus, redisStatus] = await Promise.all([
        this.checkIPFS(),
        this.checkRedis(),
      ]);

      const systemStatus = await this.checkSystem();
      const status = this.determineOverallStatus(ipfsStatus, redisStatus, systemStatus);

      return {
        status,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        version: this.version,
        services: {
          ipfs: ipfsStatus,
          redis: redisStatus,
        },
        system: systemStatus,
      };
    } catch (error) {
      logger.error('Health check failed', { error });
      throw error;
    }
  }

  private async checkIPFS() {
    try {
      const ipfs = await this.ipfsService;
      if (!ipfs.isReady()) {
        return { connected: false };
      }

      const [stats, peerCount] = await Promise.all([
        ipfs.getRepoStats(),
        ipfs.getPeerCount(),
      ]);

      return {
        connected: true,
        peers: peerCount,
        repoSize: stats.repoSize.toString(),
      };
    } catch (error) {
      logger.error('IPFS health check failed', { error });
      return { connected: false };
    }
  }

  private async checkRedis() {
    try {
      const redis = await this.redisService;
      if (!redis.isReady()) {
        return { connected: false };
      }

      const info = await redis.getInfo();
      return {
        connected: true,
        memoryUsage: info.used_memory_human || 'unknown',
      };
    } catch (error) {
      logger.error('Redis health check failed', { error });
      return { connected: false };
    }
  }

  private async checkSystem() {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    return {
      memoryUsage: {
        total: totalMem,
        free: freeMem,
        usedPercent: (usedMem / totalMem) * 100,
      },
      cpuLoad: os.loadavg(),
      diskUsage: await this.getDiskUsage(),
    };
  }

  private async getDiskUsage() {
    // This is a placeholder. In production, we should use a proper disk usage library
    // like `disk-space` or implement system-specific commands
    return {
      total: 0,
      free: 0,
      usedPercent: 0,
    };
  }

  private determineOverallStatus(
    ipfsStatus: { connected: boolean },
    redisStatus: { connected: boolean },
    systemStatus: { memoryUsage: { usedPercent: number } }
  ): 'healthy' | 'degraded' | 'unhealthy' {
    if (!ipfsStatus.connected || !redisStatus.connected) {
      return 'unhealthy';
    }

    if (systemStatus.memoryUsage.usedPercent > 90) {
      return 'degraded';
    }

    return 'healthy';
  }
}

export const healthService = new HealthService();

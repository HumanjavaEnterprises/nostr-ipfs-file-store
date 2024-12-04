import axios from 'axios';
import FormData from 'form-data';
import { create, IPFSHTTPClient } from 'ipfs-http-client';
import { logger } from './logger.js';
import fetch from 'node-fetch';
import { CID } from 'multiformats/cid';

interface IPFSConfig {
  host: string;
  port: number;
  apiPath: string;
}

interface IPFSPin {
  cid: CID;
  type: string;
}

interface IPFSPinRemoteService {
  ls(options: { cid: string }): AsyncIterable<{ cid: CID; status: string }>;
}

interface IPFSPinService {
  ls(): AsyncIterable<IPFSPin>;
  rm(cid: string): Promise<void>;
  add(cid: string): Promise<void>;
  remote: IPFSPinRemoteService;
}

interface IPFSFilesService {
  stat(path: string): Promise<{ 
    cid: CID;
    size: number;
    cumulativeSize: number;
    type: string;
    blocks: number;
    mtime: number;
  }>;
}

export class IPFSService {
  private baseUrl: string;
  private ipfs: IPFSHTTPClient;
  private pin: IPFSPinService;
  private files: IPFSFilesService;
  private ready: boolean = false;
  private static instance: IPFSService | null = null;

  private constructor(config: Partial<IPFSConfig> = {}) {
    const defaultConfig: IPFSConfig = {
      host: process.env.IPFS_HOST || 'localhost',
      port: parseInt(process.env.IPFS_PORT || '5001'),
      apiPath: '/api/v0'
    };

    const finalConfig = { ...defaultConfig, ...config };
    const protocol = process.env.IPFS_PROTOCOL || 'http';

    // Ensure we're using the same port configuration throughout
    const ipfsUrl = `${protocol}://${finalConfig.host}:${finalConfig.port}`;
    this.ipfs = create({ url: process.env.IPFS_API || ipfsUrl });
    this.pin = this.ipfs.pin as unknown as IPFSPinService;
    this.files = this.ipfs.files as unknown as IPFSFilesService;
    this.baseUrl = `${ipfsUrl}${finalConfig.apiPath}`;
  }

  public static async getInstance(config?: Partial<IPFSConfig>): Promise<IPFSService> {
    if (!IPFSService.instance) {
      IPFSService.instance = new IPFSService(config);
      await IPFSService.instance.checkConnection();
    }
    return IPFSService.instance;
  }

  public static async waitForReady(timeoutMs: number = 30000): Promise<boolean> {
    const instance = await this.getInstance();
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeoutMs) {
      if (instance.isReady()) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
      await instance.checkConnection();
    }
    
    return instance.isReady();
  }

  private async checkConnection(): Promise<void> {
    try {
      const response = await fetch(`${this.baseUrl}/version`);
      if (response.ok) {
        this.ready = true;
        logger.info('IPFS connection established');
      }
    } catch (error) {
      logger.error('Failed to connect to IPFS:', error);
      this.ready = false;
    }
  }

  public isReady(): boolean {
    return this.ready;
  }

  async addFile(buffer: Buffer): Promise<{ cid: string; size: number }> {
    try {
      const result = await this.ipfs.add(buffer);
      await this.pin.add(result.cid.toString());
      return {
        cid: result.cid.toString(),
        size: result.size
      };
    } catch (error) {
      logger.error('Error adding file to IPFS:', error);
      throw error;
    }
  }

  async addBuffer(buffer: Buffer): Promise<{ cid: string }> {
    try {
      const result = await this.ipfs.add(buffer);
      await this.pin.add(result.cid.toString());
      return { cid: result.cid.toString() };
    } catch (error) {
      logger.error('Error adding buffer to IPFS:', error);
      throw error;
    }
  }

  async pinFile(cid: string): Promise<void> {
    try {
      await this.pin.add(cid);
      logger.info(`File ${cid} pinned successfully`);
    } catch (error) {
      logger.error(`Error pinning file ${cid}:`, error);
      throw error;
    }
  }

  async getPublicGatewayUrl(): Promise<string> {
    // Use configurable gateway with fallback
    return process.env.IPFS_PUBLIC_GATEWAY || 'https://ipfs.io';
  }

  async isFileAvailable(cid: string): Promise<boolean> {
    try {
      const gatewayUrl = await this.getPublicGatewayUrl();
      const response = await fetch(`${gatewayUrl}/ipfs/${cid}`, {
        method: 'HEAD'
      });
      return response.ok;
    } catch (error) {
      logger.error(`Error checking file availability for ${cid}:`, error);
      return false;
    }
  }

  async listPins(): Promise<Array<{ cid: string }>> {
    try {
      const pins = this.pin.ls();
      const results: Array<{ cid: string }> = [];
      for await (const pin of pins) {
        results.push({ cid: pin.cid.toString() });
      }
      return results;
    } catch (error) {
      logger.error('Error listing pins:', error);
      throw error;
    }
  }

  async getPinInfo(cid: string): Promise<{ peerCount: number }> {
    try {
      const peers = this.pin.remote.ls({ cid });
      const peerList = [];
      for await (const peer of peers) {
        peerList.push(peer);
      }
      return {
        peerCount: peerList.length + 1 // +1 for our own pin
      };
    } catch (error) {
      logger.error(`Error getting pin info for ${cid}:`, error);
      throw error;
    }
  }

  async getFileStat(cid: string): Promise<{ mtime: Date }> {
    try {
      const stat = await this.files.stat(`/ipfs/${cid}`);
      return {
        mtime: new Date(stat.mtime)
      };
    } catch (error) {
      logger.error(`Error getting file stat for ${cid}:`, error);
      throw error;
    }
  }

  async unpinFile(cid: string): Promise<void> {
    try {
      await this.pin.rm(cid);
      logger.info(`Unpinned file: ${cid}`);
    } catch (error) {
      logger.error(`Error unpinning file ${cid}:`, error);
      throw error;
    }
  }
}

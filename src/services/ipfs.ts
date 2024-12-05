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

  public async getRepoStats() {
    try {
      const response = await fetch(`${this.baseUrl}/stats/repo`);
      if (!response.ok) {
        throw new Error(`Failed to get repo stats: ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      logger.error('Error getting repo stats:', error);
      throw error;
    }
  }

  public async getPeerCount(): Promise<number> {
    try {
      let peerCount = 0;
      for await (const _ of this.ipfs.swarm.peers()) {
        peerCount++;
      }
      return peerCount;
    } catch (error) {
      logger.error('Error getting peer count:', error);
      return 0;
    }
  }

  public async getFileStat(path: string) {
    try {
      return await this.files.stat(path);
    } catch (error) {
      logger.error(`Error getting file stat for ${path}:`, error);
      throw error;
    }
  }

  /**
   * Upload a file to IPFS
   * @param file Buffer containing the file data
   * @param options Upload options (filename and pin)
   * @returns Promise with the CID and size of the uploaded content
   */
  public async uploadFile(file: Buffer, options: { filename?: string; pin?: boolean } = {}): Promise<{ cid: string; size: number }> {
    try {
      const formData = new FormData();
      formData.append('file', file, options.filename);
      
      const response = await axios.post(`${this.baseUrl}/add`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
      });

      const result = { 
        cid: response.data.Hash,
        size: response.data.Size || file.length
      };

      // Pin the file if requested
      if (options.pin) {
        await this.pinFile(result.cid);
      }

      return result;
    } catch (error) {
      logger.error('Error uploading file:', error);
      throw error;
    }
  }

  public async pinFile(cid: string): Promise<void> {
    try {
      await this.pin.add(cid);
      logger.info(`File ${cid} pinned successfully`);
    } catch (error) {
      logger.error(`Error pinning file ${cid}:`, error);
      throw error;
    }
  }

  public async unpinFile(cid: string): Promise<void> {
    try {
      await this.pin.rm(cid);
      logger.info(`File ${cid} unpinned successfully`);
    } catch (error) {
      logger.error(`Error unpinning file ${cid}:`, error);
      throw error;
    }
  }

  public async listPins(): Promise<IPFSPin[]> {
    try {
      const pins: IPFSPin[] = [];
      for await (const pin of this.pin.ls()) {
        pins.push(pin);
      }
      return pins;
    } catch (error) {
      logger.error('Error listing pins:', error);
      throw error;
    }
  }

  public async getPinInfo(cid: string): Promise<{ peerCount: number }> {
    try {
      const peers = this.pin.remote.ls({ cid });
      let peerCount = 0;
      for await (const _ of peers) {
        peerCount++;
      }
      return {
        peerCount: peerCount + 1 // +1 for our own pin
      };
    } catch (error) {
      logger.error(`Error getting pin info for ${cid}:`, error);
      throw error;
    }
  }

  /**
   * Add a buffer to IPFS
   * @param buffer The buffer to add
   * @returns Promise with the CID of the added content
   */
  async addBuffer(buffer: Buffer): Promise<{ cid: string }> {
    try {
      const formData = new FormData();
      formData.append('file', buffer);
      
      const response = await axios.post(`${this.baseUrl}/add`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
      });

      return { cid: response.data.Hash };
    } catch (error) {
      logger.error('Error adding buffer to IPFS:', error);
      throw error;
    }
  }

  /**
   * Get the public gateway URL for IPFS content
   * @returns The public gateway URL
   */
  async getPublicGatewayUrl(): Promise<string> {
    return process.env.IPFS_PUBLIC_GATEWAY || 'https://ipfs.io';
  }
}

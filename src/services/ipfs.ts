import axios from 'axios';
import FormData from 'form-data';
import { create } from 'ipfs-http-client';
import { logger } from './logger.js';
import fetch from 'node-fetch';

interface IPFSConfig {
  host: string;
  port: number;
  protocol: string;
  apiPath: string;
}

export class IPFSService {
  private baseUrl: string;
  private ipfs;
  private static instance: IPFSService;
  private ready: boolean = false;

  constructor(config: Partial<IPFSConfig> = {}) {
    const defaultConfig: IPFSConfig = {
      host: process.env.IPFS_HOST || 'localhost',
      port: parseInt(process.env.IPFS_PORT || '5001'),
      protocol: process.env.IPFS_PROTOCOL || 'http',
      apiPath: '/api/v0'
    };

    const finalConfig = { ...defaultConfig, ...config };
    this.baseUrl = `${finalConfig.protocol}://${finalConfig.host}:${finalConfig.port}${finalConfig.apiPath}`;
    // Ensure we're using the same port configuration throughout
    const ipfsUrl = `${finalConfig.protocol}://${finalConfig.host}:${finalConfig.port}`;
    this.ipfs = create({ url: process.env.IPFS_API || ipfsUrl });
    this.checkConnection();
  }

  private async checkConnection() {
    try {
      await this.ipfs.id();
      this.ready = true;
      logger.info('IPFS connection established');
    } catch (error) {
      this.ready = false;
      logger.error('Failed to connect to IPFS:', error);
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  static getInstance(): IPFSService {
    if (!IPFSService.instance) {
      IPFSService.instance = new IPFSService();
    }
    return IPFSService.instance;
  }

  async uploadFile(buffer: Buffer): Promise<string> {
    try {
      const formData = new FormData();
      formData.append('file', buffer);

      const response = await axios.post(`${this.baseUrl}/add`, formData, {
        headers: {
          ...formData.getHeaders(),
          'Content-Type': 'multipart/form-data'
        },
        params: {
          pin: true // Automatically pin the file
        }
      });

      return response.data.Hash;
    } catch (error) {
      logger.error('Error uploading to IPFS:', error);
      throw error;
    }
  }

  async addBuffer(buffer: Buffer): Promise<{ cid: string }> {
    try {
      const result = await this.ipfs.add(buffer);
      return { cid: result.cid.toString() };
    } catch (error) {
      logger.error('Error adding buffer to IPFS:', error);
      throw error;
    }
  }

  async getPublicGatewayUrl(): Promise<string> {
    // Use a reliable public gateway
    return 'https://ipfs.io';
  }

  async pinFile(cid: string): Promise<void> {
    try {
      await this.ipfs.pin.add(cid);
      logger.info(`File ${cid} pinned successfully`);
    } catch (error) {
      logger.error(`Error pinning file ${cid}:`, error);
      throw error;
    }
  }

  async isFileAvailable(cid: string): Promise<boolean> {
    try {
      const response = await fetch(`${await this.getPublicGatewayUrl()}/ipfs/${cid}`, {
        method: 'HEAD'
      });
      return response.ok;
    } catch (error) {
      logger.error(`Error checking file availability for ${cid}:`, error);
      return false;
    }
  }
}

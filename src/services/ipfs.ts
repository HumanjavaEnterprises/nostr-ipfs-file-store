import axios from 'axios';
import FormData from 'form-data';

interface IPFSConfig {
  host: string;
  port: number;
  protocol: string;
  apiPath: string;
}

export class IPFSService {
  private baseUrl: string;

  constructor(config: Partial<IPFSConfig> = {}) {
    const defaultConfig: IPFSConfig = {
      host: process.env.IPFS_HOST || 'localhost',
      port: parseInt(process.env.IPFS_PORT || '5001'),
      protocol: process.env.IPFS_PROTOCOL || 'http',
      apiPath: '/api/v0'
    };

    const finalConfig = { ...defaultConfig, ...config };
    this.baseUrl = `${finalConfig.protocol}://${finalConfig.host}:${finalConfig.port}${finalConfig.apiPath}`;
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
      console.error('Error uploading to IPFS:', error);
      throw error;
    }
  }

  async getFile(cid: string): Promise<Buffer> {
    try {
      const response = await axios.get(`${this.baseUrl}/cat`, {
        params: { arg: cid },
        responseType: 'arraybuffer'
      });

      return Buffer.from(response.data);
    } catch (error) {
      console.error('Error getting file from IPFS:', error);
      throw error;
    }
  }

  async isConnected(): Promise<boolean> {
    try {
      const response = await axios.get(`${this.baseUrl}/id`);
      return !!response.data.ID;
    } catch (error) {
      return false;
    }
  }

  async pinFile(cid: string): Promise<boolean> {
    try {
      await axios.post(`${this.baseUrl}/pin/add`, null, {
        params: { arg: cid }
      });
      return true;
    } catch (error) {
      console.error('Error pinning file:', error);
      return false;
    }
  }

  async unpinFile(cid: string): Promise<boolean> {
    try {
      await axios.post(`${this.baseUrl}/pin/rm`, null, {
        params: { arg: cid }
      });
      return true;
    } catch (error) {
      console.error('Error unpinning file:', error);
      return false;
    }
  }
}

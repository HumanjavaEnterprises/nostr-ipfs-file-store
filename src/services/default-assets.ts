import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { IPFSService, PinnedFile } from './ipfs.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class DefaultAssetsService {
  private static instance: DefaultAssetsService;
  private ipfsService!: IPFSService;
  private defaultAvatarPath: string;
  private defaultAvatarCID: string | null = null;

  private constructor() {
    this.defaultAvatarPath = path.join(__dirname, '../../config/assets/default-avatar.png');
  }

  private async initialize() {
    if (!this.ipfsService) {
      this.ipfsService = await IPFSService.getInstance();
    }
  }

  public static async getInstance(): Promise<DefaultAssetsService> {
    if (!DefaultAssetsService.instance) {
      DefaultAssetsService.instance = new DefaultAssetsService();
      await DefaultAssetsService.instance.initialize();
    }
    return DefaultAssetsService.instance;
  }

  public getDefaultAvatarPath(): string {
    return this.defaultAvatarPath;
  }

  private async checkExistingPin(): Promise<string | null> {
    try {
      const pins = await this.ipfsService.getPinnedFiles();
      const defaultAvatarPin = pins.find((pin: PinnedFile) => pin.name === 'default-avatar');
      
      if (defaultAvatarPin?.cid) {
        // Verify the file is still accessible
        const isAvailable = await this.ipfsService.getFileStat(defaultAvatarPin.cid);
        if (isAvailable) {
          this.defaultAvatarCID = defaultAvatarPin.cid;
          const gateway = await this.ipfsService.getPublicGatewayUrl();
          return `${gateway}/ipfs/${defaultAvatarPin.cid}`;
        }
      }
      return null;
    } catch (error) {
      logger.error('Error checking existing default avatar pin:', error);
      return null;
    }
  }

  public async uploadDefaultAvatarToIPFS(): Promise<string | null> {
    try {
      // First check if we already have it pinned
      const existingUrl = await this.checkExistingPin();
      if (existingUrl) {
        logger.info(`Default avatar already pinned and available at: ${existingUrl}`);
        return existingUrl;
      }

      // Check if IPFS node is available
      const cid = 'QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn';
      const isAvailable = await this.ipfsService.getFileStat(cid);
      if (!isAvailable) {
        logger.error('IPFS node is not available');
        return null;
      }

      // Read the default avatar file
      const avatarBuffer = await readFile(this.defaultAvatarPath);

      // Upload to IPFS
      const result = await this.ipfsService.addBuffer(avatarBuffer);
      if (!result?.cid) {
        logger.error('Failed to upload default avatar to IPFS');
        return null;
      }

      // Pin the file to ensure it stays available
      await this.ipfsService.pinFile(result.cid, 'default-avatar');

      // Get the gateway URL
      const gateway = await this.ipfsService.getPublicGatewayUrl();
      const ipfsUrl = `${gateway}/ipfs/${result.cid}`;

      this.defaultAvatarCID = result.cid;
      logger.info(`Default avatar uploaded to IPFS: ${ipfsUrl}`);
      return ipfsUrl;
    } catch (error) {
      logger.error('Error uploading default avatar:', error);
      return null;
    }
  }

  public getDefaultAvatarCID(): string | null {
    return this.defaultAvatarCID;
  }

  public async getDefaultAvatarSource(): Promise<string> {
    // In development or if IPFS upload hasn't happened yet, return local file path
    if (process.env.NODE_ENV === 'development' || !this.defaultAvatarCID) {
      return `file://${this.defaultAvatarPath}`;
    }
    
    // In production with IPFS, return the IPFS gateway URL
    const gateway = await this.ipfsService.getPublicGatewayUrl();
    return `${gateway}/ipfs/${this.defaultAvatarCID}`;
  }
}

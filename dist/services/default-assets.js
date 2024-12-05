import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { IPFSService } from './ipfs.js';
import { logger } from './logger.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export class DefaultAssetsService {
    static instance;
    ipfsService;
    defaultAvatarPath;
    defaultAvatarCID = null;
    constructor() {
        this.defaultAvatarPath = path.join(__dirname, '../../config/assets/default-avatar.png');
    }
    async initialize() {
        if (!this.ipfsService) {
            this.ipfsService = await IPFSService.getInstance();
        }
    }
    static async getInstance() {
        if (!DefaultAssetsService.instance) {
            DefaultAssetsService.instance = new DefaultAssetsService();
            await DefaultAssetsService.instance.initialize();
        }
        return DefaultAssetsService.instance;
    }
    getDefaultAvatarPath() {
        return this.defaultAvatarPath;
    }
    async uploadDefaultAvatarToIPFS() {
        try {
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
            await this.ipfsService.pinFile(result.cid);
            // Get the gateway URL
            const gateway = await this.ipfsService.getPublicGatewayUrl();
            const ipfsUrl = `${gateway}/ipfs/${result.cid}`;
            this.defaultAvatarCID = result.cid;
            logger.info(`Default avatar uploaded to IPFS: ${ipfsUrl}`);
            return ipfsUrl;
        }
        catch (error) {
            logger.error('Error uploading default avatar:', error);
            return null;
        }
    }
    getDefaultAvatarCID() {
        return this.defaultAvatarCID;
    }
    async getDefaultAvatarSource() {
        // In development or if IPFS upload hasn't happened yet, return local file path
        if (process.env.NODE_ENV === 'development' || !this.defaultAvatarCID) {
            return `file://${this.defaultAvatarPath}`;
        }
        // In production with IPFS, return the IPFS gateway URL
        const gateway = await this.ipfsService.getPublicGatewayUrl();
        return `${gateway}/ipfs/${this.defaultAvatarCID}`;
    }
}
//# sourceMappingURL=default-assets.js.map
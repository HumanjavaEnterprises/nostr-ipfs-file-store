import { create } from 'ipfs-http-client';
import { logger } from './logger.js';
import fetch from 'node-fetch';
export class IPFSService {
    baseUrl;
    ipfs;
    pin;
    files;
    ready = false;
    static instance = null;
    constructor(config = {}) {
        const defaultConfig = {
            host: process.env.IPFS_HOST || 'localhost',
            port: parseInt(process.env.IPFS_PORT || '5001'),
            apiPath: '/api/v0'
        };
        const finalConfig = { ...defaultConfig, ...config };
        const protocol = process.env.IPFS_PROTOCOL || 'http';
        // Ensure we're using the same port configuration throughout
        const ipfsUrl = `${protocol}://${finalConfig.host}:${finalConfig.port}`;
        this.ipfs = create({ url: process.env.IPFS_API || ipfsUrl });
        this.pin = this.ipfs.pin;
        this.files = this.ipfs.files;
        this.baseUrl = `${ipfsUrl}${finalConfig.apiPath}`;
    }
    static async getInstance(config) {
        if (!IPFSService.instance) {
            IPFSService.instance = new IPFSService(config);
            await IPFSService.instance.checkConnection();
        }
        return IPFSService.instance;
    }
    static async waitForReady(timeoutMs = 30000) {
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
    async checkConnection() {
        try {
            const response = await fetch(`${this.baseUrl}/version`);
            if (response.ok) {
                this.ready = true;
                logger.info('IPFS connection established');
            }
        }
        catch (error) {
            logger.error('Failed to connect to IPFS:', error);
            this.ready = false;
        }
    }
    isReady() {
        return this.ready;
    }
    async addFile(buffer) {
        try {
            const result = await this.ipfs.add(buffer);
            await this.pin.add(result.cid.toString());
            return {
                cid: result.cid.toString(),
                size: result.size
            };
        }
        catch (error) {
            logger.error('Error adding file to IPFS:', error);
            throw error;
        }
    }
    async addBuffer(buffer) {
        try {
            const result = await this.ipfs.add(buffer);
            await this.pin.add(result.cid.toString());
            return { cid: result.cid.toString() };
        }
        catch (error) {
            logger.error('Error adding buffer to IPFS:', error);
            throw error;
        }
    }
    async pinFile(cid) {
        try {
            await this.pin.add(cid);
            logger.info(`File ${cid} pinned successfully`);
        }
        catch (error) {
            logger.error(`Error pinning file ${cid}:`, error);
            throw error;
        }
    }
    async getPublicGatewayUrl() {
        // Use configurable gateway with fallback
        return process.env.IPFS_PUBLIC_GATEWAY || 'https://ipfs.io';
    }
    async isFileAvailable(cid) {
        try {
            const gatewayUrl = await this.getPublicGatewayUrl();
            const response = await fetch(`${gatewayUrl}/ipfs/${cid}`, {
                method: 'HEAD'
            });
            return response.ok;
        }
        catch (error) {
            logger.error(`Error checking file availability for ${cid}:`, error);
            return false;
        }
    }
    async listPins() {
        try {
            const pins = this.pin.ls();
            const results = [];
            for await (const pin of pins) {
                results.push({ cid: pin.cid.toString() });
            }
            return results;
        }
        catch (error) {
            logger.error('Error listing pins:', error);
            throw error;
        }
    }
    async getPinInfo(cid) {
        try {
            const peers = this.pin.remote.ls({ cid });
            const peerList = [];
            for await (const peer of peers) {
                peerList.push(peer);
            }
            return {
                peerCount: peerList.length + 1 // +1 for our own pin
            };
        }
        catch (error) {
            logger.error(`Error getting pin info for ${cid}:`, error);
            throw error;
        }
    }
    async getFileStat(cid) {
        try {
            const stat = await this.files.stat(`/ipfs/${cid}`);
            return {
                mtime: new Date(stat.mtime)
            };
        }
        catch (error) {
            logger.error(`Error getting file stat for ${cid}:`, error);
            throw error;
        }
    }
    async unpinFile(cid) {
        try {
            await this.pin.rm(cid);
            logger.info(`Unpinned file: ${cid}`);
        }
        catch (error) {
            logger.error(`Error unpinning file ${cid}:`, error);
            throw error;
        }
    }
}
//# sourceMappingURL=ipfs.js.map
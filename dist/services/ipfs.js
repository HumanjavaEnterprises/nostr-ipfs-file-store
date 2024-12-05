import axios from 'axios';
import FormData from 'form-data';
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
    async getRepoStats() {
        try {
            const response = await fetch(`${this.baseUrl}/stats/repo`);
            if (!response.ok) {
                throw new Error(`Failed to get repo stats: ${response.statusText}`);
            }
            return await response.json();
        }
        catch (error) {
            logger.error('Error getting repo stats:', error);
            throw error;
        }
    }
    async getPeerCount() {
        try {
            let peerCount = 0;
            for await (const _ of this.ipfs.swarm.peers()) {
                peerCount++;
            }
            return peerCount;
        }
        catch (error) {
            logger.error('Error getting peer count:', error);
            return 0;
        }
    }
    async getFileStat(path) {
        try {
            return await this.files.stat(path);
        }
        catch (error) {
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
    async uploadFile(file, options = {}) {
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
        }
        catch (error) {
            logger.error('Error uploading file:', error);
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
    async unpinFile(cid) {
        try {
            await this.pin.rm(cid);
            logger.info(`File ${cid} unpinned successfully`);
        }
        catch (error) {
            logger.error(`Error unpinning file ${cid}:`, error);
            throw error;
        }
    }
    async listPins() {
        try {
            const pins = [];
            for await (const pin of this.pin.ls()) {
                pins.push(pin);
            }
            return pins;
        }
        catch (error) {
            logger.error('Error listing pins:', error);
            throw error;
        }
    }
    async getPinInfo(cid) {
        try {
            const peers = this.pin.remote.ls({ cid });
            let peerCount = 0;
            for await (const _ of peers) {
                peerCount++;
            }
            return {
                peerCount: peerCount + 1 // +1 for our own pin
            };
        }
        catch (error) {
            logger.error(`Error getting pin info for ${cid}:`, error);
            throw error;
        }
    }
    /**
     * Add a buffer to IPFS
     * @param buffer The buffer to add
     * @returns Promise with the CID of the added content
     */
    async addBuffer(buffer) {
        try {
            const formData = new FormData();
            formData.append('file', buffer);
            const response = await axios.post(`${this.baseUrl}/add`, formData, {
                headers: {
                    ...formData.getHeaders(),
                },
            });
            return { cid: response.data.Hash };
        }
        catch (error) {
            logger.error('Error adding buffer to IPFS:', error);
            throw error;
        }
    }
    /**
     * Get the public gateway URL for IPFS content
     * @returns The public gateway URL
     */
    async getPublicGatewayUrl() {
        return process.env.IPFS_PUBLIC_GATEWAY || 'https://ipfs.io';
    }
}
//# sourceMappingURL=ipfs.js.map
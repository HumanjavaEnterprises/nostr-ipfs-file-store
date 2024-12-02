import axios from 'axios';
import FormData from 'form-data';
import { create } from 'ipfs-http-client';
import { logger } from './logger.js';
import fetch from 'node-fetch';
export class IPFSService {
    constructor(config = {}) {
        const defaultConfig = {
            host: process.env.IPFS_HOST || 'localhost',
            port: parseInt(process.env.IPFS_PORT || '5001'),
            protocol: process.env.IPFS_PROTOCOL || 'http',
            apiPath: '/api/v0'
        };
        const finalConfig = { ...defaultConfig, ...config };
        this.baseUrl = `${finalConfig.protocol}://${finalConfig.host}:${finalConfig.port}${finalConfig.apiPath}`;
        this.ipfs = create({ url: process.env.IPFS_API || 'http://localhost:5001' });
    }
    async uploadFile(buffer) {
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
        }
        catch (error) {
            console.error('Error uploading to IPFS:', error);
            throw error;
        }
    }
    async getFile(cid) {
        try {
            const response = await axios.get(`${this.baseUrl}/cat`, {
                params: { arg: cid },
                responseType: 'arraybuffer'
            });
            return Buffer.from(response.data);
        }
        catch (error) {
            console.error('Error getting file from IPFS:', error);
            throw error;
        }
    }
    async isConnected() {
        try {
            const response = await axios.get(`${this.baseUrl}/id`);
            return !!response.data.ID;
        }
        catch (error) {
            return false;
        }
    }
    async pinFile(cid) {
        try {
            await axios.post(`${this.baseUrl}/pin/add`, null, {
                params: { arg: cid }
            });
            return true;
        }
        catch (error) {
            console.error('Error pinning file:', error);
            return false;
        }
    }
    async unpinFile(cid) {
        try {
            await axios.post(`${this.baseUrl}/pin/rm`, null, {
                params: { arg: cid }
            });
            return true;
        }
        catch (error) {
            console.error('Error unpinning file:', error);
            return false;
        }
    }
    async addToIPFS(data) {
        try {
            const result = await this.ipfs.add(data);
            return result.cid.toString();
        }
        catch (error) {
            logger.error('Error adding to IPFS:', error);
            throw error;
        }
    }
    getGatewayUrl(cid) {
        return `https://cloudflare-ipfs.com/ipfs/${cid}`;
    }
    async fetchAndStoreImage(url) {
        try {
            // Fetch the image
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Failed to fetch image: ${response.statusText}`);
            }
            // Get the image data as a buffer
            const imageBuffer = await response.buffer();
            // Store in IPFS
            const cid = await this.addToIPFS(imageBuffer);
            logger.info(`Stored image in IPFS with CID: ${cid}`);
            // Return the HTTP gateway URL instead of ipfs:// protocol
            return this.getGatewayUrl(cid);
        }
        catch (error) {
            logger.error('Error fetching and storing image:', error);
            return null;
        }
    }
    async storeProfileImages(profile) {
        const updatedProfile = { ...profile };
        try {
            // Store profile picture if it exists
            if (profile.picture) {
                const pictureUrl = await this.fetchAndStoreImage(profile.picture);
                if (pictureUrl) {
                    updatedProfile.picture_ipfs = pictureUrl;
                    // Keep the original URL as a backup
                    updatedProfile.picture_original = profile.picture;
                }
            }
            // Store banner if it exists
            if (profile.banner) {
                const bannerUrl = await this.fetchAndStoreImage(profile.banner);
                if (bannerUrl) {
                    updatedProfile.banner_ipfs = bannerUrl;
                    // Keep the original URL as a backup
                    updatedProfile.banner_original = profile.banner;
                }
            }
            return updatedProfile;
        }
        catch (error) {
            logger.error('Error storing profile images:', error);
            return profile;
        }
    }
}

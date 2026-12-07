import { create } from 'kubo-rpc-client';
import { logger } from '../utils/logger.js';
export class IPFSService {
    static instance;
    client;
    pinnedFiles = new Map(); // CID -> npub mapping
    baseUrl;
    /**
     * Validate CID format to prevent path traversal and injection attacks.
     * CIDs are alphanumeric base-encoded strings (Base58, Base32, Base36).
     */
    validateCid(cid) {
        if (!cid || !/^[a-zA-Z0-9]+$/.test(cid)) {
            throw new Error('Invalid CID format');
        }
    }
    constructor() {
        const host = process.env.IPFS_API_HOST || '127.0.0.1';
        const port = process.env.IPFS_API_PORT || '5001';
        this.baseUrl = `http://${host}:${port}`;
        logger.info(`Initializing IPFS client with URL: ${this.baseUrl}`);
        this.client = create({
            url: this.baseUrl,
            protocol: 'http',
            host,
            port: parseInt(port, 10)
        });
        this.loadPinnedFiles();
    }
    static getInstance() {
        if (!IPFSService.instance) {
            IPFSService.instance = new IPFSService();
        }
        return IPFSService.instance;
    }
    async loadPinnedFiles() {
        try {
            // Load pinned files from IPFS node
            for await (const pin of this.client.pin.ls()) {
                this.pinnedFiles.set(pin.cid.toString(), '');
            }
            logger.info(`Loaded ${this.pinnedFiles.size} pinned files`);
        }
        catch (error) {
            logger.error('Error loading pinned files:', error);
        }
    }
    async addBuffer(buffer) {
        try {
            const result = await this.client.add(buffer);
            return {
                cid: result.cid.toString(),
                size: result.size
            };
        }
        catch (error) {
            logger.error('Error adding buffer to IPFS:', error);
            throw new Error(`Failed to add buffer: ${error.message}`);
        }
    }
    async getPublicGatewayUrl() {
        return process.env.IPFS_GATEWAY_URL || 'https://ipfs.io';
    }
    async getPeerCount() {
        try {
            const peers = await this.client.swarm.peers();
            return peers.length;
        }
        catch (error) {
            logger.error('Error getting peer count:', error);
            return 0;
        }
    }
    async getStats() {
        try {
            const stats = await this.client.stats.repo();
            return {
                repoSize: Number(stats.repoSize),
                storageMax: Number(stats.storageMax),
                numObjects: Number(stats.numObjects)
            };
        }
        catch (error) {
            logger.error('Error getting IPFS stats:', error);
            throw new Error(`Failed to get IPFS stats: ${error.message}`);
        }
    }
    async getPeers() {
        try {
            const peers = await this.client.swarm.peers();
            return peers.map((peer) => ({
                addr: peer.addr.toString(),
                peer: peer.peer.toString(),
                latency: peer.latency,
                muxer: peer.muxer,
                streams: peer.streams
            }));
        }
        catch (error) {
            logger.error('Error getting peers:', error);
            throw new Error(`Failed to get peers: ${error.message}`);
        }
    }
    async uploadFile(file, metadata) {
        try {
            const result = await this.client.add({
                content: file,
                ...metadata
            });
            const cid = result.cid.toString();
            // Pin by default when adding
            await this.pinFile(cid, metadata.npub);
            return {
                cid,
                size: result.size
            };
        }
        catch (error) {
            logger.error('Error uploading file to IPFS:', error);
            throw new Error(`Failed to upload file: ${error.message}`);
        }
    }
    async pinFile(cid, npub) {
        this.validateCid(cid);
        try {
            await this.client.pin.add(cid);
            this.pinnedFiles.set(cid, npub);
            logger.info(`Pinned file ${cid} for ${npub}`);
            return {
                success: true,
                message: `Successfully pinned ${cid}`
            };
        }
        catch (error) {
            logger.error('Error pinning file:', error);
            throw new Error(`Failed to pin file: ${error.message}`);
        }
    }
    async unpinFile(cid) {
        this.validateCid(cid);
        try {
            if (!await this.isPinned(cid)) {
                return {
                    success: false,
                    message: `File ${cid} is not pinned`
                };
            }
            await this.client.pin.rm(cid);
            this.pinnedFiles.delete(cid);
            logger.info(`Unpinned file ${cid}`);
            return {
                success: true,
                message: `Successfully unpinned ${cid}`
            };
        }
        catch (error) {
            logger.error('Error unpinning file:', error);
            throw new Error(`Failed to unpin file: ${error.message}`);
        }
    }
    async isPinned(cid) {
        this.validateCid(cid);
        return this.pinnedFiles.has(cid);
    }
    async listPins(npub) {
        try {
            const pins = npub
                ? Array.from(this.pinnedFiles.entries())
                    .filter(([_, owner]) => owner === npub)
                    .map(([cid]) => cid)
                : Array.from(this.pinnedFiles.keys());
            return pins;
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error('Error listing pins:', errorMessage);
            throw new Error(`Failed to list pins: ${errorMessage}`);
        }
    }
    async getPinnedFiles() {
        const pinnedFiles = [];
        try {
            for await (const pin of this.client.pin.ls()) {
                const cid = pin.cid.toString();
                // Try to get the pin name from our local map
                const name = this.pinnedFiles.get(cid) || undefined;
                pinnedFiles.push({ cid, name });
            }
            return pinnedFiles;
        }
        catch (error) {
            logger.error('Error getting pinned files:', error);
            return [];
        }
    }
    async getNodeInfo() {
        try {
            const [id, version] = await Promise.all([
                this.client.id(),
                this.client.version()
            ]);
            return {
                id: id.id,
                version: version.version,
                pinnedCount: this.pinnedFiles.size
            };
        }
        catch (error) {
            logger.error('Error getting node info:', error);
            throw error;
        }
    }
    async gc() {
        try {
            await this.client.repo.gc();
            logger.info('Garbage collection completed');
        }
        catch (error) {
            logger.error('Error during garbage collection:', error);
            throw error;
        }
    }
    async getFileStat(cid) {
        this.validateCid(cid);
        try {
            const stat = await this.client.files.stat(`/ipfs/${cid}`);
            return {
                size: Number(stat.size),
                cumulativeSize: Number(stat.cumulativeSize),
                mtime: new Date(stat.mtime?.secs ? Number(stat.mtime.secs) * 1000 : Date.now())
            };
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error('Error getting file stat:', errorMessage);
            throw new Error(`Failed to get file stat: ${errorMessage}`);
        }
    }
    async getPinInfo(cid) {
        this.validateCid(cid);
        try {
            const pinInfo = await this.client.pin.ls({ paths: [cid] });
            let peerCount = 0;
            for await (const info of pinInfo) {
                // Get the number of peers from the IPFS swarm
                const peers = await this.client.swarm.peers();
                peerCount = peers.length;
                return {
                    type: info.type,
                    pinned: true,
                    peerCount
                };
            }
            return {
                type: 'none',
                pinned: false,
                peerCount: 0
            };
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error('Error getting pin info:', errorMessage);
            throw new Error(`Failed to get pin info: ${errorMessage}`);
        }
    }
    isReady() {
        try {
            return this.client !== undefined;
        }
        catch (error) {
            logger.error('Error checking IPFS readiness:', error);
            return false;
        }
    }
}
//# sourceMappingURL=ipfs.js.map
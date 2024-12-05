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
export declare class IPFSService {
    private baseUrl;
    private ipfs;
    private pin;
    private files;
    private ready;
    private static instance;
    private constructor();
    static getInstance(config?: Partial<IPFSConfig>): Promise<IPFSService>;
    static waitForReady(timeoutMs?: number): Promise<boolean>;
    private checkConnection;
    isReady(): boolean;
    getRepoStats(): Promise<any>;
    getPeerCount(): Promise<number>;
    getFileStat(path: string): Promise<{
        cid: CID;
        size: number;
        cumulativeSize: number;
        type: string;
        blocks: number;
        mtime: number;
    }>;
    /**
     * Upload a file to IPFS
     * @param file Buffer containing the file data
     * @param options Upload options (filename and pin)
     * @returns Promise with the CID and size of the uploaded content
     */
    uploadFile(file: Buffer, options?: {
        filename?: string;
        pin?: boolean;
    }): Promise<{
        cid: string;
        size: number;
    }>;
    pinFile(cid: string): Promise<void>;
    unpinFile(cid: string): Promise<void>;
    listPins(): Promise<IPFSPin[]>;
    getPinInfo(cid: string): Promise<{
        peerCount: number;
    }>;
    /**
     * Add a buffer to IPFS
     * @param buffer The buffer to add
     * @returns Promise with the CID of the added content
     */
    addBuffer(buffer: Buffer): Promise<{
        cid: string;
    }>;
    /**
     * Get the public gateway URL for IPFS content
     * @returns The public gateway URL
     */
    getPublicGatewayUrl(): Promise<string>;
}
export {};

interface IPFSConfig {
    host: string;
    port: number;
    apiPath: string;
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
    addFile(buffer: Buffer): Promise<{
        cid: string;
        size: number;
    }>;
    addBuffer(buffer: Buffer): Promise<{
        cid: string;
    }>;
    pinFile(cid: string): Promise<void>;
    getPublicGatewayUrl(): Promise<string>;
    isFileAvailable(cid: string): Promise<boolean>;
    listPins(): Promise<Array<{
        cid: string;
    }>>;
    getPinInfo(cid: string): Promise<{
        peerCount: number;
    }>;
    getFileStat(cid: string): Promise<{
        mtime: Date;
    }>;
    unpinFile(cid: string): Promise<void>;
}
export {};

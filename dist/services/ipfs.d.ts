interface IPFSConfig {
    host: string;
    port: number;
    protocol: string;
    apiPath: string;
}
export declare class IPFSService {
    private baseUrl;
    private ipfs;
    constructor(config?: Partial<IPFSConfig>);
    uploadFile(buffer: Buffer): Promise<string>;
    getFile(cid: string): Promise<Buffer>;
    isConnected(): Promise<boolean>;
    pinFile(cid: string): Promise<boolean>;
    unpinFile(cid: string): Promise<boolean>;
    addToIPFS(data: Buffer): Promise<string>;
    private getGatewayUrl;
    fetchAndStoreImage(url: string): Promise<string | null>;
    storeProfileImages(profile: any): Promise<any>;
}
export {};

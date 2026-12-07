interface AddResult {
    cid: string;
    size: number;
}
interface IPFSStats {
    repoSize: number;
    storageMax: number;
    numObjects: number;
}
interface PeerInfo {
    addr: string;
    peer: string;
    latency?: string;
    muxer?: string;
    streams?: string[];
}
interface FileStat {
    size: number;
    cumulativeSize: number;
    mtime: Date;
}
interface PinInfo {
    type: string;
    pinned: boolean;
    peerCount: number;
}
interface PinnedFile {
    cid: string;
    name?: string;
}
export { PinnedFile };
export declare class IPFSService {
    private static instance;
    private client;
    private pinnedFiles;
    private baseUrl;
    /**
     * Validate CID format to prevent path traversal and injection attacks.
     * CIDs are alphanumeric base-encoded strings (Base58, Base32, Base36).
     */
    private validateCid;
    private constructor();
    static getInstance(): IPFSService;
    private loadPinnedFiles;
    addBuffer(buffer: Buffer): Promise<AddResult>;
    getPublicGatewayUrl(): Promise<string>;
    getPeerCount(): Promise<number>;
    getStats(): Promise<IPFSStats>;
    getPeers(): Promise<PeerInfo[]>;
    uploadFile(file: Buffer, metadata: any): Promise<{
        cid: string;
        size: number;
    }>;
    pinFile(cid: string, npub: string): Promise<{
        success: boolean;
        message: string;
    }>;
    unpinFile(cid: string): Promise<{
        success: boolean;
        message: string;
    }>;
    isPinned(cid: string): Promise<boolean>;
    listPins(npub?: string): Promise<string[]>;
    getPinnedFiles(): Promise<PinnedFile[]>;
    getNodeInfo(): Promise<any>;
    gc(): Promise<void>;
    getFileStat(cid: string): Promise<FileStat>;
    getPinInfo(cid: string): Promise<PinInfo>;
    isReady(): boolean;
}

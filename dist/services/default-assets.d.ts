export declare class DefaultAssetsService {
    private static instance;
    private ipfsService;
    private defaultAvatarPath;
    private defaultAvatarCID;
    private constructor();
    private initialize;
    static getInstance(): Promise<DefaultAssetsService>;
    getDefaultAvatarPath(): string;
    private checkExistingPin;
    uploadDefaultAvatarToIPFS(): Promise<string | null>;
    getDefaultAvatarCID(): string | null;
    getDefaultAvatarSource(): Promise<string>;
}

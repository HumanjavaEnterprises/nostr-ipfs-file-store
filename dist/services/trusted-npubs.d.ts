export declare class TrustedNpubsService {
    private static instance;
    private trustedNpubs;
    private readonly npubsPath;
    private constructor();
    static getInstance(): TrustedNpubsService;
    private loadTrustedNpubs;
    isTrustedNpub(npub: string): Promise<boolean>;
}

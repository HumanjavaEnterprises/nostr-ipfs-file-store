export declare class NostrService {
    private static instance;
    private constructor();
    static getInstance(): NostrService;
    static validatePubkey(pubkey: string): boolean;
    static verifySignature(pubkey: string, signature: string, metadata: object): Promise<boolean>;
    verifySignature(pubkey: string, signature: string, data: any): Promise<boolean>;
}

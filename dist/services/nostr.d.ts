export declare class NostrService {
    private relays;
    constructor();
    verifySignature(pubkey: string, signature: string, data: any): Promise<boolean>;
    validatePubkey(pubkey: string): boolean;
}

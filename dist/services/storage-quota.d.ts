export interface StorageQuota {
    npub: string;
    usedBytes: number;
    totalBytes: number;
    tier: 'free' | 'premium';
}
export declare class StorageQuotaService {
    private static instance;
    private supabase;
    private constructor();
    static getInstance(): StorageQuotaService;
    getQuota(npub: string): Promise<StorageQuota>;
    updateUsage(npub: string, bytesAdded: number): Promise<void>;
    upgradeToPremium(npub: string): Promise<void>;
}

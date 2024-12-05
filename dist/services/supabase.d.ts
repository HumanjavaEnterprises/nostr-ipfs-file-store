export interface ProfileRecord {
    id: string;
    pubkey: string;
    picture_url?: string;
    banner_url?: string;
    picture_ipfs?: string;
    banner_ipfs?: string;
    content: string;
    created_at: string;
    updated_at: string;
}
export interface KeyRecord {
    id: string;
    pubkey: string;
    encrypted_key: string;
    key_type: string;
    created_at: string;
    updated_at: string;
}
export declare class SupabaseService {
    private static instance;
    private client;
    private constructor();
    static getInstance(): SupabaseService;
    upsertProfile(profile: Omit<ProfileRecord, 'id' | 'created_at' | 'updated_at'>): Promise<ProfileRecord | null>;
    getProfile(pubkey: string): Promise<ProfileRecord | null>;
    subscribeToProfileChanges(callback: (payload: any) => void): Promise<() => void>;
    upsertKey(key: Omit<KeyRecord, 'id' | 'created_at' | 'updated_at'>): Promise<KeyRecord | null>;
    getKey(pubkey: string, keyType: string): Promise<KeyRecord | null>;
    deleteKey(pubkey: string, keyType: string): Promise<boolean>;
    listKeys(pubkey: string): Promise<KeyRecord[]>;
}

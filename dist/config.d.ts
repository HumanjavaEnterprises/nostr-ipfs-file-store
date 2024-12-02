export declare const config: {
    port: number;
    ipfs: {
        port: number;
        host: string;
        protocol: string;
        gateway: string;
    };
    supabase: {
        url: string;
        key: string;
    };
    nostr: {
        primaryRelay: string;
        fallbackRelays: string[];
    };
};

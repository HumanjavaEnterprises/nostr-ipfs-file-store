export declare const config: {
    port: number;
    ipfs: {
        host: string;
        port: number;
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

import dotenv from 'dotenv';
import { z } from 'zod';
// Load environment variables
dotenv.config();
// Define configuration schema
const configSchema = z.object({
    port: z.number().default(3000),
    ipfs: z.object({
        host: z.string().default('localhost'),
        port: z.number().default(5001),
        protocol: z.string().default('http'),
        gateway: z.string().default('http://localhost:8080')
    }),
    supabase: z.object({
        url: z.string(),
        key: z.string(),
    }),
    nostr: z.object({
        primaryRelay: z.string().default('wss://relay.maiqr.app'),
        fallbackRelays: z.array(z.string()).default([
            'wss://relay.damus.io',
            'wss://nos.lol',
            'wss://relay.nostr.band'
        ])
    })
});
// Parse and validate configuration
export const config = configSchema.parse({
    port: Number(process.env.PORT || 3000),
    ipfs: {
        host: process.env.IPFS_HOST || 'localhost',
        port: Number(process.env.IPFS_PORT || 5001),
        protocol: process.env.IPFS_PROTOCOL || 'http',
        gateway: process.env.IPFS_GATEWAY || 'http://localhost:8080'
    },
    supabase: {
        url: process.env.SUPABASE_URL,
        key: process.env.SUPABASE_KEY,
    },
    nostr: {
        primaryRelay: process.env.NOSTR_PRIMARY_RELAY || 'wss://relay.maiqr.app',
        fallbackRelays: process.env.NOSTR_FALLBACK_RELAYS ?
            JSON.parse(process.env.NOSTR_FALLBACK_RELAYS) :
            ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band']
    }
});
//# sourceMappingURL=config.js.map
import { EventEmitter } from 'events';
export interface NostrProfile {
    pubkey: string;
    picture?: string;
    banner?: string;
    pictureIpfs?: string;
    bannerIpfs?: string;
    lastUpdated: Date;
    content: string;
}
export interface RelayStatus {
    url: string;
    connected: boolean;
    lastError?: string;
    lastSuccess?: Date;
}
interface ProfileEvents {
    'profile:updated': (profile: NostrProfile) => void;
    'relay:status': (status: RelayStatus) => void;
    'error': (error: Error) => void;
}
export declare interface ProfileWatcher {
    on<U extends keyof ProfileEvents>(event: U, listener: ProfileEvents[U]): this;
    emit<U extends keyof ProfileEvents>(event: U, ...args: Parameters<ProfileEvents[U]>): boolean;
}
export declare class ProfileWatcher extends EventEmitter {
    private pool;
    private profiles;
    private primaryRelay;
    private fallbackRelays;
    private relayStatuses;
    private subscriptions;
    private reconnectTimeout;
    private healthCheckInterval;
    constructor();
    private initializeRelayStatuses;
    private startHealthChecks;
    private checkRelayHealth;
    private updateRelayStatus;
    private getActiveRelays;
    private handleProfileEvent;
    watchProfile(pubkey: string): Promise<void>;
    unwatchProfile(pubkey: string): Promise<void>;
    getProfile(pubkey: string): NostrProfile | undefined;
    getAllProfiles(): NostrProfile[];
    getRelayStatus(): Map<string, RelayStatus>;
    cleanup(): void;
}
export {};

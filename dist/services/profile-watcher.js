import { SimplePool } from 'nostr-tools';
import { EventEmitter } from 'events';
export class ProfileWatcher extends EventEmitter {
    pool;
    profiles;
    primaryRelay;
    fallbackRelays;
    relayStatuses;
    subscriptions;
    reconnectTimeout = 5000; // 5 seconds
    healthCheckInterval = null;
    constructor() {
        super();
        this.pool = new SimplePool();
        this.profiles = new Map();
        this.relayStatuses = new Map();
        this.subscriptions = new Map();
        // Configure relays
        this.primaryRelay = 'wss://relay.maiqr.app';
        this.fallbackRelays = [
            'wss://relay.damus.io',
            'wss://nos.lol',
            'wss://relay.nostr.band'
        ];
        // Initialize relay statuses
        this.initializeRelayStatuses();
        // Start health checks
        this.startHealthChecks();
    }
    initializeRelayStatuses() {
        this.relayStatuses.set(this.primaryRelay, {
            url: this.primaryRelay,
            connected: false
        });
        for (const relay of this.fallbackRelays) {
            this.relayStatuses.set(relay, {
                url: relay,
                connected: false
            });
        }
    }
    startHealthChecks() {
        // Check relay health every 30 seconds
        this.healthCheckInterval = setInterval(() => {
            this.checkRelayHealth();
        }, 30000);
    }
    async checkRelayHealth() {
        const checkRelay = async (url) => {
            try {
                let isConnected = false;
                const sub = this.pool.sub([url], [{ kinds: [0], limit: 1 }]);
                sub.on('event', () => {
                    isConnected = true;
                });
                return new Promise((resolve) => {
                    const timeout = setTimeout(() => {
                        sub.unsub();
                        resolve(isConnected);
                    }, 3000);
                    setTimeout(() => {
                        clearTimeout(timeout);
                        sub.unsub();
                        resolve(isConnected);
                    }, 2000);
                });
            }
            catch (error) {
                return false;
            }
        };
        // Check primary relay first
        const primaryStatus = await checkRelay(this.primaryRelay);
        this.updateRelayStatus(this.primaryRelay, primaryStatus);
        // If primary is down, check fallbacks
        if (!primaryStatus) {
            console.log(`Primary relay ${this.primaryRelay} is down, checking fallbacks...`);
            for (const relay of this.fallbackRelays) {
                const status = await checkRelay(relay);
                this.updateRelayStatus(relay, status);
            }
        }
    }
    updateRelayStatus(url, connected) {
        const status = this.relayStatuses.get(url) || { url, connected: false };
        status.connected = connected;
        if (connected) {
            status.lastSuccess = new Date();
        }
        else {
            status.lastError = 'Connection failed';
        }
        this.relayStatuses.set(url, status);
        this.emit('relay:status', status);
    }
    getActiveRelays() {
        // Start with primary relay if it's connected
        if (this.relayStatuses.get(this.primaryRelay)?.connected) {
            return [this.primaryRelay];
        }
        // Otherwise, use connected fallback relays
        return this.fallbackRelays.filter(relay => this.relayStatuses.get(relay)?.connected);
    }
    handleProfileEvent(event) {
        try {
            const profile = JSON.parse(event.content);
            const nostrProfile = {
                pubkey: event.pubkey,
                picture: profile.picture,
                banner: profile.banner,
                lastUpdated: new Date(event.created_at * 1000),
                content: event.content
            };
            const existing = this.profiles.get(event.pubkey);
            if (!existing || existing.lastUpdated < nostrProfile.lastUpdated) {
                this.profiles.set(event.pubkey, nostrProfile);
                this.emit('profile:updated', nostrProfile);
            }
        }
        catch (error) {
            this.emit('error', new Error(`Error processing profile event for ${event.pubkey}: ${error}`));
        }
    }
    async watchProfile(pubkey) {
        if (this.subscriptions.has(pubkey)) {
            console.log(`Already watching profile: ${pubkey}`);
            return;
        }
        const filter = {
            kinds: [0], // kind 0 is profile metadata
            authors: [pubkey]
        };
        const activeRelays = this.getActiveRelays();
        if (activeRelays.length === 0) {
            const error = new Error('No active relays available');
            this.emit('error', error);
            throw error;
        }
        console.log(`Subscribing to ${activeRelays.join(', ')} for ${pubkey}`);
        const sub = this.pool.sub(activeRelays, [filter]);
        sub.on('event', (event) => {
            this.handleProfileEvent(event);
        });
        this.subscriptions.set(pubkey, sub);
    }
    async unwatchProfile(pubkey) {
        const sub = this.subscriptions.get(pubkey);
        if (sub) {
            sub.unsub();
            this.subscriptions.delete(pubkey);
        }
    }
    getProfile(pubkey) {
        return this.profiles.get(pubkey);
    }
    getAllProfiles() {
        return Array.from(this.profiles.values());
    }
    getRelayStatus() {
        return new Map(this.relayStatuses);
    }
    cleanup() {
        // Clean up subscriptions
        for (const sub of this.subscriptions.values()) {
            sub.unsub();
        }
        this.subscriptions.clear();
        this.profiles.clear();
        // Close pool connections and cleanup
        this.pool.close([this.primaryRelay, ...this.fallbackRelays]);
        // Clear interval
        if (this.healthCheckInterval) {
            clearInterval(this.healthCheckInterval);
            this.healthCheckInterval = null;
        }
        // Remove all listeners
        this.removeAllListeners();
    }
}
//# sourceMappingURL=profile-watcher.js.map
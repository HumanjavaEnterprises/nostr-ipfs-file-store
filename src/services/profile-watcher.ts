import { SimplePool, Filter, Event } from 'nostr-tools';
import { EventEmitter } from 'events';

// Define subscription interface based on nostr-tools usage
interface NostrSubscription {
  close: () => void;
}

export interface NostrProfile {
  pubkey: string;
  picture?: string;
  banner?: string;
  pictureIpfs?: string;
  bannerIpfs?: string;
  lastUpdated: Date;
  content: string;  // Raw profile content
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

export class ProfileWatcher extends EventEmitter {
  private pool: SimplePool;
  private profiles: Map<string, NostrProfile>;
  private primaryRelay: string;
  private fallbackRelays: string[];
  private relayStatuses: Map<string, RelayStatus>;
  private subscriptions: Map<string, NostrSubscription>;
  private reconnectTimeout: number = 5000; // 5 seconds
  private healthCheckInterval: NodeJS.Timeout | null = null;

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

  private initializeRelayStatuses(): void {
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

  private startHealthChecks(): void {
    // Check relay health every 30 seconds
    this.healthCheckInterval = setInterval(() => {
      this.checkRelayHealth();
    }, 30000);
  }

  private async checkRelayHealth(): Promise<void> {
    const checkRelay = async (url: string): Promise<boolean> => {
      try {
        let isConnected = false;
        const sub = this.pool.subscribeMany(
          [url],
          [{ kinds: [0], limit: 1 }],
          {
            onevent: () => {
              isConnected = true;
            }
          }
        );

        return new Promise<boolean>((resolve) => {
          const timeout = setTimeout(() => {
            sub.close();
            resolve(isConnected);
          }, 3000);

          setTimeout(() => {
            clearTimeout(timeout);
            sub.close();
            resolve(isConnected);
          }, 2000);
        });
      } catch (error) {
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

  private updateRelayStatus(url: string, connected: boolean): void {
    const status = this.relayStatuses.get(url) || { url, connected: false };
    status.connected = connected;
    if (connected) {
      status.lastSuccess = new Date();
    } else {
      status.lastError = 'Connection failed';
    }
    this.relayStatuses.set(url, status);
    
    this.emit('relay:status', status);
  }

  private getActiveRelays(): string[] {
    // Start with primary relay if it's connected
    if (this.relayStatuses.get(this.primaryRelay)?.connected) {
      return [this.primaryRelay];
    }

    // Otherwise, use connected fallback relays
    return this.fallbackRelays.filter(relay => 
      this.relayStatuses.get(relay)?.connected
    );
  }

  private handleProfileEvent(event: Event): void {
    try {
      const profile = JSON.parse(event.content);
      const nostrProfile: NostrProfile = {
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
    } catch (error) {
      this.emit('error', new Error(`Error processing profile event for ${event.pubkey}: ${error}`));
    }
  }

  async watchProfile(pubkey: string): Promise<void> {
    if (this.subscriptions.has(pubkey)) {
      console.log(`Already watching profile: ${pubkey}`);
      return;
    }

    const filter: Filter = {
      kinds: [0],  // kind 0 is profile metadata
      authors: [pubkey]
    };

    const activeRelays = this.getActiveRelays();
    if (activeRelays.length === 0) {
      const error = new Error('No active relays available');
      this.emit('error', error);
      throw error;
    }

    console.log(`Subscribing to ${activeRelays.join(', ')} for ${pubkey}`);
    const sub = this.pool.subscribeMany(
      activeRelays,
      [filter],
      {
        onevent: this.handleProfileEvent.bind(this),
        oneose: () => {
          console.log(`Initial load complete for ${pubkey}`);
        }
      }
    );

    this.subscriptions.set(pubkey, sub);
  }

  async unwatchProfile(pubkey: string): Promise<void> {
    const sub = this.subscriptions.get(pubkey);
    if (sub) {
      sub.close();
      this.subscriptions.delete(pubkey);
    }
  }

  getProfile(pubkey: string): NostrProfile | undefined {
    return this.profiles.get(pubkey);
  }

  getAllProfiles(): NostrProfile[] {
    return Array.from(this.profiles.values());
  }

  getRelayStatus(): Map<string, RelayStatus> {
    return new Map(this.relayStatuses);
  }

  cleanup(): void {
    // Clean up subscriptions
    for (const sub of this.subscriptions.values()) {
      sub.close();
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

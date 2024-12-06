declare class NostrWebSocket {
    subscriptions: Set<any>;
    connect(): void;
    ws: WebSocket | undefined;
    subscribeToProfile(npub: any): void;
    unsubscribeFromProfile(npub: any): void;
    handleProfileUpdate(profile: any): void;
}

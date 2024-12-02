export interface UnsignedEvent {
    kind: number;
    pubkey: string;
    created_at: number;
    tags: string[][];
    content: string;
}
export interface Event extends UnsignedEvent {
    id: string;
    sig: string;
}
export interface NostrSubscription {
    unsub: () => void;
    on: (event: string, callback: (event: any) => void) => void;
}

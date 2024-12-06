import { NostrEvent, Event } from '../types/nostr.js';
export declare class NostrService {
    private static instance;
    private constructor();
    static getInstance(): NostrService;
    static validatePubkey(pubkey: string): boolean;
    static verifySignature(pubkey: string, signature: string, data: any): Promise<boolean>;
    validatePubkey(pubkey: string): boolean;
    createEvent(kind: number, content: string, pubkey: string, tags?: string[][]): NostrEvent;
    signEvent(event: NostrEvent, privateKey: string): Promise<Event>;
}

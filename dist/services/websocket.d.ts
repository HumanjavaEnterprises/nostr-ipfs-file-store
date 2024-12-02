export declare class WebSocketService {
    private static instance;
    private wss;
    private clients;
    private constructor();
    static getInstance(): WebSocketService;
    initialize(server: any): void;
    private handleMessage;
    broadcast(message: string): void;
    broadcastToSubscribers(npub: string, message: string): void;
}

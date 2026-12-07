import { Server } from 'http';
export declare class WebSocketService {
    private static instance;
    private wsServer;
    private heartbeat;
    private alive;
    private ipfsService;
    private total;
    private perIp;
    private ipOf;
    private constructor();
    static getInstance(): WebSocketService;
    initialize(server: Server): void;
    close(): void;
    private handleMessage;
    private handleStatusCheck;
    private handleFileUpload;
    private sendError;
}

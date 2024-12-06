import { Server } from 'http';
export declare class AppServer {
    private static instance;
    private app;
    private server;
    private wsService;
    private ipfsService;
    private constructor();
    static getInstance(): AppServer;
    private setupMiddleware;
    private setupRoutes;
    private initialize;
    start(port?: number): Promise<void>;
    getHttpServer(): Server;
}

import { WebSocketServer } from 'ws';
import { logger } from '../utils/logger.js';
import { IPFSService } from './ipfs.js';
import { checkFileContent, getAllowedTypes, isOriginAllowed, wsLimits, MAX_FILE_SIZE } from '../security.js';
export class WebSocketService {
    static instance = null;
    wsServer = null;
    heartbeat = null;
    alive = new WeakSet();
    ipfsService;
    constructor() {
        this.ipfsService = IPFSService.getInstance();
    }
    static getInstance() {
        if (!WebSocketService.instance) {
            WebSocketService.instance = new WebSocketService();
        }
        return WebSocketService.instance;
    }
    initialize(server) {
        if (this.wsServer) {
            logger.info('WebSocket server already initialized');
            return;
        }
        // Attach to the app's existing HTTP server so HTTP and WebSocket share one port.
        const limits = wsLimits();
        const wss = new WebSocketServer({
            server,
            maxPayload: limits.maxPayload,
            verifyClient: (info) => isOriginAllowed(info.origin || undefined, info.req.headers.host),
        });
        this.wsServer = wss;
        wss.on('connection', (socket) => {
            const ws = socket;
            this.alive.add(ws);
            ws.on('pong', () => this.alive.add(ws));
            let windowStart = Date.now();
            let count = 0;
            ws.on('message', async (raw) => {
                const now = Date.now();
                if (now - windowStart >= limits.windowMs) {
                    windowStart = now;
                    count = 0;
                }
                if (++count > limits.maxMessages) {
                    this.sendError(ws, 'Too many messages');
                    ws.close(1008, 'Rate limit exceeded');
                    return;
                }
                let message;
                try {
                    message = JSON.parse(raw.toString());
                }
                catch {
                    this.sendError(ws, 'Invalid message format');
                    return;
                }
                await this.handleMessage(ws, message);
            });
            ws.on('error', (error) => {
                logger.error('WebSocket error:', error);
            });
            ws.on('close', () => {
                logger.info('Client disconnected');
            });
        });
        // Heartbeat every 30s: terminate clients that did not answer the last ping.
        this.heartbeat = setInterval(() => {
            for (const client of wss.clients) {
                if (!this.alive.has(client)) {
                    client.terminate();
                    continue;
                }
                this.alive.delete(client);
                client.ping();
            }
        }, 30000);
        this.heartbeat.unref();
        wss.on('close', () => {
            if (this.heartbeat)
                clearInterval(this.heartbeat);
            this.heartbeat = null;
        });
    }
    close() {
        this.wsServer?.close();
        this.wsServer = null;
    }
    async handleMessage(ws, message) {
        try {
            const { type, data } = message;
            switch (type) {
                case 'upload':
                    await this.handleFileUpload(ws, message);
                    break;
                case 'status':
                    await this.handleStatusCheck(ws, message);
                    break;
                default:
                    this.sendError(ws, 'Invalid message type');
            }
        }
        catch (error) {
            logger.error('Error handling WebSocket message:', error);
            this.sendError(ws, 'Invalid message format');
        }
    }
    async handleStatusCheck(ws, message) {
        if (!message.data?.fileId) {
            this.sendError(ws, 'Missing fileId');
            return;
        }
        const status = ws.uploadStatus?.get(message.data.fileId);
        ws.send(JSON.stringify({
            type: 'status',
            data: {
                fileId: message.data.fileId,
                status: status || 'unknown'
            }
        }));
    }
    async handleFileUpload(ws, message) {
        if (!message.data?.fileId || !message.data.file) {
            this.sendError(ws, 'Missing fileId or file data');
            return;
        }
        const fileId = message.data.fileId;
        const file = Buffer.from(message.data.file.toString(), 'base64');
        const metadata = message.data.metadata || {};
        if (file.length > MAX_FILE_SIZE) {
            this.sendError(ws, 'File too large. Maximum size is 10MB');
            return;
        }
        if (!checkFileContent(file)) {
            ws.send(JSON.stringify({
                type: 'error',
                data: { message: 'Unsupported file type', code: 415, allowed: getAllowedTypes() }
            }));
            return;
        }
        try {
            if (!ws.uploadStatus) {
                ws.uploadStatus = new Map();
            }
            ws.uploadStatus.set(fileId, 'uploading');
            ws.send(JSON.stringify({
                type: 'upload',
                data: {
                    fileId,
                    status: 'uploading'
                }
            }));
            const result = await this.ipfsService.uploadFile(file, metadata);
            if (ws.uploadStatus) {
                ws.uploadStatus.set(fileId, 'completed');
            }
            ws.send(JSON.stringify({
                type: 'upload',
                data: {
                    fileId,
                    status: 'completed',
                    cid: result.cid,
                    size: result.size
                }
            }));
        }
        catch (error) {
            logger.error('Error handling file upload:', error);
            if (ws.uploadStatus) {
                ws.uploadStatus.set(fileId, 'failed');
            }
            this.sendError(ws, 'Failed to upload file');
        }
    }
    sendError(ws, message) {
        ws.send(JSON.stringify({
            type: 'error',
            data: {
                message
            }
        }));
    }
}
//# sourceMappingURL=websocket.js.map
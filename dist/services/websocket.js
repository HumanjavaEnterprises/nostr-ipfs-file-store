import { WebSocketServer } from 'ws';
import { logger } from '../utils/logger.js';
import { IPFSService } from './ipfs.js';
import { checkFileContent, getAllowedTypes, isOriginAllowed, wsLimits, MAX_FILE_SIZE, clientIp, requestProtocol, getUploadCounter } from '../security.js';
export class WebSocketService {
    static instance = null;
    wsServer = null;
    heartbeat = null;
    alive = new WeakSet();
    ipfsService;
    total = 0;
    perIp = new Map();
    ipOf = new WeakMap();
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
            verifyClient: (info, cb) => {
                const req = info.req;
                if (!isOriginAllowed(info.origin || undefined, req.headers.host, requestProtocol(req))) {
                    return cb(false, 403, 'Origin not allowed');
                }
                if (this.total >= limits.maxTotal)
                    return cb(false, 503, 'Too many connections');
                if ((this.perIp.get(clientIp(req)) ?? 0) >= limits.maxPerIp) {
                    return cb(false, 429, 'Too many connections from this address');
                }
                cb(true);
            },
        });
        this.wsServer = wss;
        wss.on('connection', (socket, req) => {
            const ws = socket;
            const ip = clientIp(req);
            this.total++;
            this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
            this.ipOf.set(ws, ip);
            ws.once('close', () => {
                this.total--;
                const n = (this.perIp.get(ip) ?? 1) - 1;
                if (n <= 0)
                    this.perIp.delete(ip);
                else
                    this.perIp.set(ip, n);
            });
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
        if (!getUploadCounter().hit(this.ipOf.get(ws) ?? 'unknown')) {
            ws.send(JSON.stringify({
                type: 'error',
                data: { message: 'Too many requests, please try again later', code: 429 }
            }));
            return;
        }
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
import { logger } from '../utils/logger.js';
import { IPFSService } from './ipfs.js';
import { NostrWSServer } from '@humanjavaenterprises/nostr-websocket-utils';
export class WebSocketService {
    static instance = null;
    wsServer = null;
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
        const options = {
            heartbeatInterval: 30000,
            logger,
            handlers: {
                message: async (ws, message) => {
                    await this.handleMessage(ws, message);
                },
                error: (ws, error) => {
                    logger.error('WebSocket error:', error);
                },
                close: (ws) => {
                    logger.info('Client disconnected');
                }
            }
        };
        this.wsServer = new NostrWSServer(server, options);
        logger.info('WebSocket server initialized');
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
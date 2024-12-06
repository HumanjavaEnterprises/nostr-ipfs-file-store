import { WebSocket } from 'ws';
export interface WSMessage {
    type: 'subscribe' | 'unsubscribe' | 'upload' | 'status' | 'pin' | 'unpin' | 'list_pins';
    data: {
        npub?: string;
        fileId?: string;
        file?: Buffer;
        metadata?: any;
        cid?: string;
    };
}
export type UploadStatus = 'uploading' | 'completed' | 'failed' | 'unknown';
export interface ExtendedWebSocket extends WebSocket {
    subscriptions?: Set<string>;
    uploadStatus?: Map<string, UploadStatus>;
}

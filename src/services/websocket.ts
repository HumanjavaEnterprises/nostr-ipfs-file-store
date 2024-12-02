import WebSocket from 'ws';
import { Server } from 'http';
import { EventEmitter } from 'events';

export interface WebSocketMessage {
  type: 'profile_update' | 'image_update' | 'error';
  data: any;
}

export class WebSocketService extends EventEmitter {
  private wss: WebSocket.Server;
  private clients: Set<WebSocket> = new Set();

  constructor(server: Server) {
    super();
    this.wss = new WebSocket.Server({ server });
    this.setupWebSocket();
  }

  private setupWebSocket() {
    this.wss.on('connection', (ws: WebSocket) => {
      console.log('New WebSocket connection');
      this.clients.add(ws);

      ws.on('message', this.handleMessage.bind(this));

      ws.on('close', () => {
        this.clients.delete(ws);
        console.log('Client disconnected');
      });

      // Send initial connection success message
      ws.send(JSON.stringify({ type: 'connection', data: { status: 'connected' } }));
    });
  }

  private handleMessage(message: WebSocket.RawData) {
    try {
      const parsedMessage = JSON.parse(message.toString()) as WebSocketMessage;
      this.emit('message', parsedMessage);
    } catch (error) {
      console.error('Error parsing WebSocket message:', error);
    }
  }

  public broadcast(message: WebSocketMessage) {
    const messageString = JSON.stringify(message);
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(messageString);
      }
    });
  }

  public notifyProfileUpdate(pubkey: string, data: any) {
    this.broadcast({
      type: 'profile_update',
      data: { pubkey, ...data }
    });
  }

  public notifyImageUpdate(pubkey: string, cid: string) {
    this.broadcast({
      type: 'image_update',
      data: { pubkey, cid }
    });
  }
}

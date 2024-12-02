import { WebSocket, WebSocketServer } from 'ws';
import { logger } from './logger.js';
import { ExtendedWebSocket } from '../types/websocket.js';

export class WebSocketService {
  private static instance: WebSocketService | null = null;
  private wss: WebSocketServer | null = null;
  private clients: Set<ExtendedWebSocket> = new Set();

  private constructor() {}

  static getInstance(): WebSocketService {
    if (!WebSocketService.instance) {
      WebSocketService.instance = new WebSocketService();
    }
    return WebSocketService.instance;
  }

  initialize(server: any): void {
    if (this.wss) {
      logger.info('WebSocket server already initialized');
      return;
    }

    this.wss = new WebSocketServer({ server });
    logger.info('WebSocket server initialized');

    this.wss.on('connection', (ws: WebSocket) => {
      const extWs = ws as ExtendedWebSocket;
      logger.info('New WebSocket connection');
      
      // Initialize client properties
      extWs.isAlive = true;
      extWs.subscriptions = new Set();
      this.clients.add(extWs);

      // Set up ping-pong
      extWs.on('pong', () => {
        extWs.isAlive = true;
      });

      // Handle messages
      extWs.on('message', (message: string) => {
        try {
          const data = JSON.parse(message.toString());
          this.handleMessage(extWs, data);
        } catch (error) {
          logger.error('Error handling WebSocket message:', error);
        }
      });

      // Handle client disconnect
      extWs.on('close', () => {
        this.clients.delete(extWs);
        logger.info('Client disconnected');
      });
    });

    // Set up heartbeat
    const interval = setInterval(() => {
      if (this.wss) {
        this.wss.clients.forEach((ws: WebSocket) => {
          const extWs = ws as ExtendedWebSocket;
          if (extWs.isAlive === false) {
            this.clients.delete(extWs);
            return extWs.terminate();
          }
          
          extWs.isAlive = false;
          extWs.ping();
        });
      }
    }, 30000);

    this.wss.on('close', () => {
      clearInterval(interval);
    });
  }

  private handleMessage(ws: ExtendedWebSocket, message: any): void {
    switch (message.type) {
      case 'subscribe':
        if (message.data?.npub) {
          ws.subscriptions.add(message.data.npub);
          logger.info(`Client subscribed to ${message.data.npub}`);
        }
        break;
      
      case 'unsubscribe':
        if (message.data?.npub) {
          ws.subscriptions.delete(message.data.npub);
          logger.info(`Client unsubscribed from ${message.data.npub}`);
        }
        break;
      
      default:
        logger.warn('Unknown message type:', message.type);
    }
  }

  broadcast(message: string): void {
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  broadcastToSubscribers(npub: string, message: string): void {
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN && client.subscriptions.has(npub)) {
        client.send(message);
      }
    });
  }
}

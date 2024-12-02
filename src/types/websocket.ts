import WebSocket from 'ws';

export type WebSocketMessageType = 
  | 'subscribe_profile'
  | 'unsubscribe_profile'
  | 'profile_update'
  | 'error';

export interface WebSocketMessage {
  type: WebSocketMessageType;
  npub?: string;
  profile?: any;
  error?: string;
}

export interface ClientSubscription {
  npub: string;
  lastUpdate: number;
}

export interface ExtendedWebSocket extends WebSocket {
  subscriptions: Set<string>; // Set of npubs
  isAlive: boolean;
  heartbeatInterval?: NodeJS.Timeout;
}

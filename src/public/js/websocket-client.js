class NostrWebSocket {
  constructor() {
    this.connect();
    this.subscriptions = new Set();
  }

  connect() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    this.ws = new WebSocket(wsUrl);
    
    this.ws.onopen = () => {
      console.log('WebSocket connected');
      // Resubscribe to previous subscriptions if any
      this.subscriptions.forEach(npub => {
        this.subscribeToProfile(npub);
      });
    };
    
    this.ws.onclose = () => {
      console.log('WebSocket disconnected. Reconnecting...');
      setTimeout(() => this.connect(), 1000);
    };
    
    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
    
    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        
        switch (message.type) {
          case 'profile_update':
            this.handleProfileUpdate(message.data.profile);
            break;
          default:
            console.log('Unknown message type:', message.type);
        }
      } catch (error) {
        console.error('Error handling WebSocket message:', error);
      }
    };
  }

  subscribeToProfile(npub) {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'subscribe',
        data: { npub }
      }));
      this.subscriptions.add(npub);
    }
  }

  unsubscribeFromProfile(npub) {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: 'unsubscribe',
        data: { npub }
      }));
      this.subscriptions.delete(npub);
    }
  }

  handleProfileUpdate(profile) {
    // Update the UI with the new profile data
    if (window.renderProfile) {
      window.renderProfile(profile);
    }

    // If we received IPFS URLs, store them for future use
    if (profile.picture_ipfs || profile.banner_ipfs) {
      localStorage.setItem(`profile_${profile.npub}_ipfs`, JSON.stringify({
        picture: profile.picture_ipfs,
        banner: profile.banner_ipfs,
        timestamp: Date.now()
      }));
    }
  }
}

// Make sure renderProfile is accessible to the WebSocket client
window.renderProfile = window.renderProfile || null;

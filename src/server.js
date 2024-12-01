const express = require('express');
const cors = require('cors');
const { createHelia } = require('helia');
const { unixfs } = require('@helia/unixfs');
const { NostrService } = require('./services/nostr');
const { IpfsService } = require('./services/ipfs');
const { profileRoutes } = require('./routes/profile');

require('dotenv').config();

const app = express();
const apiPort = process.env.API_PORT || 5001;
const gatewayPort = process.env.GATEWAY_PORT || 8080;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize services
let ipfsNode;
let ipfsService;
let nostrService;

async function initializeServices() {
  try {
    // Create IPFS node with standard ports
    ipfsNode = await createHelia({
      datastore: './data/ipfs',
      libp2p: {
        addresses: {
          listen: [
            '/ip4/0.0.0.0/tcp/4001',  // IPFS Swarm
            '/ip4/0.0.0.0/tcp/4002/ws' // WebSocket support
          ]
        }
      }
    });
    
    const fs = unixfs(ipfsNode);
    
    // Initialize services
    ipfsService = new IpfsService(ipfsNode, fs);
    nostrService = new NostrService();
    
    console.log('Services initialized successfully');
    console.log('IPFS node peer id:', ipfsNode.libp2p.peerId);
    console.log('IPFS Swarm listening on port 4001');
    console.log('IPFS API listening on port', apiPort);
    console.log('IPFS Gateway listening on port', gatewayPort);
  } catch (error) {
    console.error('Failed to initialize services:', error);
    process.exit(1);
  }
}

// Routes
app.use('/api/profile', profileRoutes(ipfsService, nostrService));

// IPFS Gateway endpoint
app.get('/ipfs/:cid', async (req, res) => {
  try {
    const { cid } = req.params;
    const data = await ipfsService.getFile(cid);
    res.send(data);
  } catch (error) {
    console.error('Error serving IPFS content:', error);
    res.status(500).json({ error: 'Failed to retrieve content' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    ipfsNode: ipfsNode ? 'connected' : 'disconnected',
    peerId: ipfsNode?.libp2p.peerId.toString(),
    nostrTools: typeof require('nostr-tools').getPublicKey === 'function' ? 'loaded' : 'not loaded'
  });
});

// Start servers
async function startServer() {
  await initializeServices();
  
  // Start API server
  app.listen(apiPort, () => {
    console.log(`API server running on port ${apiPort}`);
  });

  // Start Gateway server
  const gatewayApp = express();
  gatewayApp.use(cors());
  
  gatewayApp.get('/ipfs/:cid', async (req, res) => {
    try {
      const { cid } = req.params;
      const data = await ipfsService.getFile(cid);
      res.send(data);
    } catch (error) {
      console.error('Error serving IPFS content:', error);
      res.status(500).json({ error: 'Failed to retrieve content' });
    }
  });

  gatewayApp.listen(gatewayPort, () => {
    console.log(`Gateway server running on port ${gatewayPort}`);
  });
}

startServer().catch(console.error);

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Shutting down...');
  if (ipfsNode) {
    await ipfsNode.stop();
  }
  process.exit(0);
});

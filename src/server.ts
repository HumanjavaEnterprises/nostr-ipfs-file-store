import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { createHelia } from 'helia';
import { unixfs } from '@helia/unixfs';
import { NostrService } from './services/nostr';
import { IpfsService } from './services/ipfs';
import { profileRoutes } from './routes/profile';
import { configureSecurityMiddleware } from './config/security.config';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const apiPort = process.env.API_PORT || 5001;
const gatewayPort = process.env.GATEWAY_PORT || 8080;

// Apply security middleware first
configureSecurityMiddleware(app);

// Other middleware
app.use(cors());
app.use(express.json());

// Initialize services
let ipfsNode: any;
let ipfsService: IpfsService;
let nostrService: NostrService;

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
app.get('/ipfs/:cid', async (req: Request, res: Response) => {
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
app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    ipfsNode: ipfsNode ? 'connected' : 'disconnected',
    peerId: ipfsNode?.libp2p.peerId.toString(),
    nostrTools: typeof require('nostr-tools').getPublicKey === 'function' ? 'loaded' : 'not loaded'
  });
});

// Error handling middleware
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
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
  
  gatewayApp.get('/ipfs/:cid', async (req: Request, res: Response) => {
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
  console.log('Received SIGTERM signal. Starting graceful shutdown...');
  try {
    if (ipfsNode) {
      await ipfsNode.stop();
      console.log('IPFS node stopped');
    }
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
});

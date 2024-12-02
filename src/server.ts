import express from 'express';
import { create } from 'ipfs-http-client';
import path from 'path';
import { fileURLToPath } from 'url';
import { SimplePool, nip19, Filter, getPublicKey, getSignature } from 'nostr-tools';
import { Event, UnsignedEvent } from './types/nostr.js';
import { updateRateLimiter, validateUpdateRequest, errorHandler } from './middleware.js';
import { Metadata } from './schemas.js';
import { sha256 } from '@noble/hashes/sha256';
import cors from 'cors';
import helmet from 'helmet';
import { metricsRoutes } from './routes/metrics.js';
import { configureSecurityMiddleware } from './config/security.config.js';
import { logger } from './services/logger.js';

// Helper function to convert hex to Uint8Array
function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/.{1,2}/g)?.map(byte => parseInt(byte, 16)) || []);
}

// Helper function to convert bytes to hex
function bytesToHex(bytes: Uint8Array): string {
  return bytes.reduce((str, byte) => str + byte.toString(16).padStart(2, '0'), '');
}

// Helper function to get event hash
function getEventHash(event: UnsignedEvent): string {
  const arr = [
    0,
    event.pubkey,
    event.created_at,
    event.kind,
    event.tags,
    event.content
  ];
  const str = JSON.stringify(arr);
  const hashBytes = sha256(new TextEncoder().encode(str));
  return bytesToHex(hashBytes);
}

// Helper function to sign event
async function signEvent(event: UnsignedEvent, privateKeyHex: string): Promise<string> {
  const eventId = getEventHash(event);
  const sig = getSignature(event, privateKeyHex);
  return sig;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3001;

// Basic middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configure security middleware
configureSecurityMiddleware(app);

// Create IPFS client
const ipfs = create({ url: 'http://localhost:5001' });

// Create a Nostr connection pool
const pool = new SimplePool() as any;  

// List of relays to fetch profiles from
const RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.nostr.band'
];

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Root route - serves the profile viewer
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/index.html'));
});

// API routes
app.use('/metrics', metricsRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'healthy' });
});

// Helper function to fetch profile metadata
async function fetchProfileMetadata(pubkey: string) {
  try {
    const metadata = await pool.get(RELAYS, {
      kinds: [0],
      authors: [pubkey]
    });

    if (!metadata) {
      return null;
    }

    return JSON.parse(metadata.content);
  } catch (error) {
    console.error('Error fetching profile:', error);
    return null;
  }
}

// Helper function to get event count
async function getEventCount(pubkey: string, kind: number, withReferences?: boolean, withMedia?: boolean) {
  try {
    const filter: Filter = {
      kinds: [kind],
      authors: [pubkey]
    };

    const events = await Promise.race([
      new Promise<Event[]>(resolve => setTimeout(() => resolve([]), 5000)),
      new Promise<Event[]>(resolve => {
        const events: Event[] = [];
        const sub = pool.subscribeMany(RELAYS, [{...filter}], {
          onevent(event: Event) {
            events.push(event);
          },
          oneose() {
            resolve(events);
          }
        });
        setTimeout(() => sub.close(), 3000);
      })
    ]);

    if (withReferences || withMedia) {
      return events.filter(event => {
        const hasReferences = withReferences ? event.tags.some(tag => tag[0] === 'e') : true;
        const hasMedia = withMedia ? event.tags.some(tag => tag[0] === 'r') : true;
        return hasReferences && hasMedia;
      }).length;
    }

    return events.length;
  } catch (error) {
    console.error('Error getting event count:', error);
    return 0;
  }
}

// Helper function to get zaps count
async function getZapsCount(pubkey: string) {
  try {
    const filter: Filter = {
      kinds: [9735],
      '#p': [pubkey]
    };

    const events = await Promise.race([
      new Promise<Event[]>(resolve => setTimeout(() => resolve([]), 5000)),
      new Promise<Event[]>(resolve => {
        const events: Event[] = [];
        const sub = pool.subscribeMany(RELAYS, [{...filter}], {
          onevent(event: Event) {
            events.push(event);
          },
          oneose() {
            resolve(events);
          }
        });
        setTimeout(() => sub.close(), 3000);
      })
    ]);

    return events.length;
  } catch (error) {
    console.error('Error getting zaps count:', error);
    return 0;
  }
}

// Nostr profile endpoint
app.get('/api/profile/:npub', async (req, res) => {
  try {
    const { npub } = req.params;
    let pubkey: string;

    try {
      // Decode npub to get hex pubkey
      const decoded = nip19.decode(npub);
      if (decoded.type !== 'npub') {
        throw new Error('Invalid npub format');
      }
      pubkey = decoded.data;
    } catch (error) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid npub format'
      });
    }

    // Fetch profile metadata
    const profile = await fetchProfileMetadata(pubkey);

    if (!profile) {
      return res.status(404).json({
        status: 'error',
        message: 'Profile not found'
      });
    }

    res.json({
      status: 'success',
      profile: {
        name: profile.name,
        about: profile.about,
        picture: profile.picture,
        banner: profile.banner,
        website: profile.website,
        nip05: profile.nip05,
        lud16: profile.lud16,
        stats: {
          notes: await getEventCount(pubkey, 1),  
          replies: await getEventCount(pubkey, 1, true),  
          reads: 0,  
          media: await getEventCount(pubkey, 1, false, true),  
          zaps: await getZapsCount(pubkey),
          relays: 5  
        },
        joinedAt: profile.created_at || null,
      }
    });
  } catch (error: any) {
    console.error('Error:', error);
    res.status(500).json({
      status: 'error',
      message: error?.message || 'An unknown error occurred'
    });
  }
});

// Profile update endpoint with rate limiting and validation
app.post('/api/profile/update',
  updateRateLimiter,
  validateUpdateRequest,
  async (req, res) => {
    try {
      const { nsec, metadata } = req.body;
      const decoded = nip19.decode(nsec);
      if (decoded.type !== 'nsec') {
        throw new Error('Invalid nsec format');
      }
      const privateKey = decoded.data as string;
      // Get public key from private key
      const publicKey = getPublicKey(privateKey);

      // Create the event template
      const eventTemplate: UnsignedEvent = {
        kind: 0,
        pubkey: publicKey,
        created_at: Math.floor(Date.now() / 1000),
        tags: [],
        content: JSON.stringify(metadata)
      };

      // Sign the event
      const sig = await signEvent(eventTemplate, privateKey);
      const event: Event = {
        ...eventTemplate,
        id: getEventHash(eventTemplate),
        sig
      };

      // Track publish attempts
      let publishedTo = 0;
      let lastError = null;

      // Publish to relay.maiqr.app and wait for confirmation
      const pub = pool.publish(['wss://relay.maiqr.app'], event);
      
      const success = await Promise.race([
        new Promise(resolve => setTimeout(() => resolve(false), 5000)),
        new Promise(resolve => {
          pub.on('ok', () => {
            publishedTo++;
            resolve(publishedTo >= 1);
          });
          pub.on('failed', (relay: string, reason: string) => {
            console.error(`Failed to publish to ${relay}:`, reason);
            lastError = reason;
            resolve(publishedTo >= 1);
          });
        })
      ]);

      if (success) {
        res.json({
          status: 'success',
          message: 'Profile updated successfully',
          publishedTo
        });
      } else {
        res.status(503).json({
          status: 'error',
          message: 'Failed to publish to enough relays',
          publishedTo,
          lastError
        });
      }
    } catch (error: any) {
      console.error('Error updating profile:', error);
      res.status(500).json({
        status: 'error',
        message: error?.message || 'An unknown error occurred'
      });
    }
});

// Error handling
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.logError(err);
    res.status(500).json({ error: 'Internal server error' });
});

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});

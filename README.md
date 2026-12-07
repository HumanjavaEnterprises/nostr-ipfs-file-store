# Nostr IPFS File Store

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub issues](https://img.shields.io/github/issues/HumanjavaEnterprises/nostr-ipfs-file-store)](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store/issues)
[![GitHub stars](https://img.shields.io/github/stars/HumanjavaEnterprises/nostr-ipfs-file-store)](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store/stargazers)
[![Node version](https://img.shields.io/node/v/nostr-ipfs-file-store)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](http://makeapullrequest.com)

An open-source, decentralized profile storage solution that integrates IPFS with Nostr for secure, permanent storage of profile data and images. Built by the community, for the community.

## Prerequisites

- Node.js 20 or higher
- A running IPFS (Kubo) daemon with its RPC API reachable (default `127.0.0.1:5001`, set with `IPFS_API_HOST` and `IPFS_API_PORT`)
- Redis server (optional; only the Redis-backed helpers use it, the core upload server starts without it)
- Nostr key pair (required)
  - `npub` (public key) for authentication
  - `nsec` (private key) for signing updates
  - Or hex format keys from a Nostr client/extension

## Features

- 🖼️ Profile image storage on IPFS
- 🔐 Nostr authentication and signing
- 🌐 Standard IPFS ports and gateway
- 📝 Profile metadata management
- 🔄 Automatic pinning of uploaded content
- 💾 Persistent IPFS storage across restarts
- 🔍 Enhanced health monitoring and diagnostics
- ⚡ Improved file upload performance
- 🧹 Automatic file expiration management
- 📊 IPFS node statistics and peer tracking
- 📈 Storage quota management
- 🔒 Trusted npubs middleware
- 🚦 Advanced error handling
- 📋 File upload validation
- 🏥 Health check system

## 🌟 Why Open Source?

We believe in the power of open collaboration and transparency. This project aims to:
- Foster innovation in the Nostr ecosystem
- Provide a reference implementation for IPFS+Nostr integration
- Enable community-driven improvements
- Build trust through code transparency
- Support decentralization principles

## 🚀 Quick Start

```bash
# Clone the repository
git clone https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store.git
cd nostr-ipfs-file-store

# Install Redis (if not already installed)
# On macOS:
brew install redis
brew services start redis
# On Linux:
sudo apt-get update
sudo apt-get install redis-server
sudo systemctl start redis-server

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your settings

# Build and start the service
npm run build
npm start
```

### Install from npm

Version 2.0.0 is the first release that installs cleanly from the npm registry.

```bash
npm install nostr-ipfs-file-store
```

Run the bundled server directly:

```bash
IPFS_API_PORT=5001 PORT=3000 node node_modules/nostr-ipfs-file-store/dist/server.js
```

Or start it from your own code (ES modules only):

```js
import { AppServer } from 'nostr-ipfs-file-store';

await AppServer.getInstance().start(3000);
```

Importing the package does not start a server; it only starts when you call `start()` or run `dist/server.js` directly. HTTP and WebSocket traffic share the same port.

## 🔧 Development vs Production

### Local Development
For local development, run the service directly from your workspace:
```bash
# Start in development mode
npm run dev

# Or use PM2 for development
pm2 start ecosystem.config.cjs
```

### Production Deployment
For production, follow the standardized deployment process:
```bash
# On production server
git clone https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store.git
cp nostr-ipfs-file-store/deploy.sh ~/deploy-ipfs.sh
chmod +x ~/deploy-ipfs.sh
./deploy-ipfs.sh
```

See [Deployment Guide](docs/deployment-guide.md) for detailed instructions.

## Project Structure

```
.
├── deploy/                 # Deployment configurations
│   ├── nginx/             # Nginx configuration files
│   └── scripts/           # Deployment scripts
├── scripts/               # Utility scripts
│   ├── check-ipfs.js      # IPFS connection checker
│   ├── dev-startup.sh     # Development startup script
│   ├── generate-keys.sh   # Key generation script
│   ├── setup-profile.js   # Profile setup utility
│   ├── shutdown.sh        # Shutdown script
│   └── startup.sh         # Production startup script
├── src/                   # Source code
├── dist/                  # Compiled code
├── docs/                  # Documentation
└── test/                  # Test files
```

## Configuration

### Environment Variables

Key environment variables for configuration:

```bash
# IPFS (Kubo) RPC API and public gateway
IPFS_API_HOST=127.0.0.1
IPFS_API_PORT=5001
IPFS_GATEWAY_URL=https://ipfs.io
PORT=3000

# File Expiration Configuration
ENABLE_FILE_EXPIRATION=true
FILE_EXPIRATION_DAYS=90
CLEANUP_INTERVAL_HOURS=24
KEEP_PINNED_FILES=true

# See .env.example for complete list
```

### Health Monitoring

The server answers two status endpoints:

- `GET /health` - service health, including whether the IPFS node is reachable (503 if not)
- `GET /status` - IPFS node status

### File Management

New file management features:

- Automatic file expiration after configurable period
- Configurable cleanup intervals
- Option to preserve pinned files
- Enhanced upload performance with streaming
- Improved error handling and logging

## Recent Updates

### IPFS Service Enhancements
- Added comprehensive health check endpoints
- Implemented file expiration management
- Improved file upload performance
- Added public gateway URL configuration
- Enhanced error handling and logging

### TypeScript Improvements
- Fixed type definitions in IPFS service
- Added proper typing for CID handling
- Improved code organization and modularity
- Enhanced type safety across services

### Documentation
- Updated deployment guide with new configuration options
- Added health monitoring documentation
- Improved maintenance guide with new features
- Updated architecture documentation

## Installation

```bash
# Clone the repository
git clone https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store.git
cd nostr-ipfs-file-store

# Install Redis (if not already installed)
# On macOS:
brew install redis
brew services start redis
# On Linux:
sudo apt-get update
sudo apt-get install redis-server
sudo systemctl start redis-server

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your settings
```

## Running with PM2

```bash
# Start the service
npm run pm2:start

# View logs
npm run pm2:logs

# Stop the service
npm run pm2:stop
```

## API Endpoints

These are the routes the server mounts in 2.0.0:

- `POST /upload` - upload a file (multipart field `file`, up to 10 MB); returns its IPFS CID
- `GET /ipfs/:cid` - fetch content by CID
- `GET /status` - IPFS node status
- `GET /health` - service health
- WebSocket on the same port - `upload` and `status` messages

The profile routes and the stricter upload checks (CID validation, file type checks by
content) are in `src/routes` and `src/config/security.config.ts` but are not mounted by the
server yet.

## Nostr Integration

This service requires Nostr for authentication and profile management. Users must have:

1. A Nostr public key (`npub`) for:
   - Authentication
   - Profile ownership verification
   - Content association

2. A Nostr private key (`nsec`) for:
   - Signing profile updates
   - Authorizing changes
   - Creating valid Nostr events

Keys can be:
- Generated using Nostr clients
- Managed via browser extensions (e.g., Alby, nos2x)
- Provided in hex format for programmatic use

### Event Types
- Kind 0: Profile metadata
- Kind 1: Profile updates
- Custom kinds: Extended profile data

## Security Considerations

- Never share your `nsec` (private key)
- Always sign events client-side
- Verify signatures server-side
- Use secure relays for Nostr communication

## Deployment

### Important Safety Note ⚠️

The deployment script **must** be run from outside the project directory to ensure a safe and reliable deployment process. This prevents any potential issues with the script trying to modify itself during deployment.

### Deployment Steps

1. **Copy the deploy script** to the parent directory:
   ```bash
   cp deploy.sh ../deploy-ipfs-noster.sh
   ```

2. **Change to the parent directory**:
   ```bash
   cd ..
   ```

3. **Make the script executable**:
   ```bash
   chmod +x deploy-ipfs-noster.sh
   ```

4. **Run the deployment**:
   ```bash
   ./deploy-ipfs-noster.sh
   ```

### What the Deploy Script Does

The deployment script performs the following tasks:
- Creates necessary directories if they don't exist
- Copies the project files to the deployment location
- Sets up environment variables and configurations
- Installs dependencies
- Starts/restarts the service using PM2

### Post-Deployment

After deployment, verify that:
1. The service is running (`pm2 status`)
2. The logs show no errors (`pm2 logs ipfs.noster`)
3. The API endpoints are accessible

## 🤝 Contributing

We welcome contributions from the community! See our [Contributing Guidelines](CONTRIBUTING.md) for details on how to:
- Submit bug reports
- Propose new features
- Create pull requests
- Join the discussion

## 📖 Documentation

### Core Documentation
- [Optimization Guide](docs/optimization-guide.md) - Detailed guide for optimizing IPFS node performance
  - Pinning strategies
  - Gateway configuration
  - Resource management
  - Performance tuning
  - Caching implementation
  - Content preprocessing
  - Monitoring setup
  - Backup strategies
- [IPFS Data Persistence](docs/ipfs-persistence.md) - Details about IPFS data storage and server restart handling

### Performance Optimization

The IPFS Profile Store is optimized for handling profile images and user content. Key optimizations include:

- **Smart Pinning**: Automatically manages content based on user activity
- **Caching**: Two-tier caching system for hot and warm content
- **Image Processing**: Automatic optimization of uploaded images
- **Resource Management**: Configurable storage limits and garbage collection
- **Monitoring**: Comprehensive metrics collection and alerting

For detailed optimization settings and strategies, see our [Optimization Guide](docs/optimization-guide.md).

## 🔐 Security

Security is a top priority. We follow these principles:
- Regular security audits
- Community security reviews
- Responsible disclosure policy
- No private key handling server-side

## 🌐 Community

- Join our [Discord](your-discord-link)
- Follow us on [Twitter](your-twitter-link)
- Star us on [GitHub](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store)

## 📜 License

MIT License - see [LICENSE](LICENSE) file for details

## 🙏 Acknowledgments

Built with love by the Nostr community. Special thanks to:
- [Nostr Protocol](https://github.com/nostr-protocol/nostr)
- [IPFS](https://ipfs.tech/)
- [Helia](https://github.com/ipfs/helia)
- All our [contributors](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store/graphs/contributors)

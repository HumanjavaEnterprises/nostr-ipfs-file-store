# IPFS Profile Store

A decentralized profile storage solution that integrates IPFS with Nostr for secure, permanent storage of profile data and images.

## Prerequisites

- Node.js v16 or higher
- IPFS daemon (optional, will run embedded node)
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

## Architecture

The service runs three main components:
- IPFS Swarm (Port 4001)
- IPFS API Server (Port 5001)
- IPFS Gateway (Port 8080)

## Installation

```bash
# Clone the repository
git clone https://github.com/HumanjavaEnterprises/ipfs-profile-store.git
cd ipfs-profile-store

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your settings
```

## Configuration

Create a `.env` file with:
```env
NODE_ENV=development
API_PORT=5001
GATEWAY_PORT=8080
SWARM_PORT=4001
IPFS_PATH=./data/ipfs
NOSTR_RELAYS=wss://relay.damus.io,wss://relay.nostr.band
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

### Profile Management
- `POST /api/profile/image`
  - Upload profile image
  - Requires Nostr pubkey in header: `x-nostr-pubkey`
  - Returns IPFS CID and Nostr event

- `GET /api/profile/image/:cid`
  - Retrieve profile image by CID

- `POST /api/profile/metadata`
  - Update profile metadata
  - Requires Nostr signed event

### IPFS Gateway
- `GET /ipfs/:cid`
  - Direct access to IPFS content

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

## Contributing

1. Fork the repository
2. Create your feature branch
3. Commit your changes
4. Push to the branch
5. Create a new Pull Request

## License

MIT License - see LICENSE file for details

## Related Projects

- [Nostr Protocol](https://github.com/nostr-protocol/nostr)
- [IPFS](https://ipfs.tech/)
- [Helia](https://github.com/ipfs/helia)

# Nostr IPFS File Store

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub issues](https://img.shields.io/github/issues/HumanjavaEnterprises/nostr-ipfs-file-store)](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store/issues)
[![GitHub stars](https://img.shields.io/github/stars/HumanjavaEnterprises/nostr-ipfs-file-store)](https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store/stargazers)
[![Node version](https://img.shields.io/node/v/nostr-ipfs-file-store)](https://nodejs.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](http://makeapullrequest.com)

An open-source file store on IPFS, built to hold Nostr profile data and images. It serves uploads and retrieval by CID over HTTP and WebSocket. Since 3.0.0 every upload must carry a signed Nostr auth event by default (see [Upload authentication](#upload-authentication)). The profile routes are not mounted.

## Prerequisites

- Node.js 20 or higher
- A running IPFS (Kubo) daemon with its RPC API reachable (default `127.0.0.1:5001`, set with `IPFS_API_HOST` and `IPFS_API_PORT`)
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
├── dist/                  # Compiled code (built, not tracked in git)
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

# Optional
LOG_LEVEL=info
NODE_ENV=production

# Security (see Security Considerations for defaults)
ALLOWED_ORIGINS=https://app.example.com

# Upload authentication (default: required)
UPLOAD_AUTH=required
UPLOAD_ALLOWED_PUBKEYS=          # optional, comma separated hex pubkeys
PUBLIC_URL=https://files.example.com   # optional, the URL clients sign in NIP-98 events
```

### Health Monitoring

The server answers two status endpoints:

- `GET /health` - service health, including whether the IPFS node is reachable (503 if not)
- `GET /status` - IPFS node status

## Installation

```bash
# Clone the repository
git clone https://github.com/HumanjavaEnterprises/nostr-ipfs-file-store.git
cd nostr-ipfs-file-store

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

These are the routes the server mounts:

- `POST /upload` - upload a file (multipart field `file`, up to 10 MB); returns its IPFS CID.
  Needs an `Authorization: Nostr ...` header unless `UPLOAD_AUTH=off`
- `GET /ipfs/:cid` - returns the gateway URL for a valid CID (400 for anything that is not a CID)
- `GET /status` - IPFS node status
- `GET /health` - service health
- WebSocket on the same port - `upload` and `status` messages. An `upload` message carries
  `data.authorization` (the same `Nostr ...` value) unless `UPLOAD_AUTH=off`

The profile routes are not mounted by the server.

## Upload authentication

By default (`UPLOAD_AUTH=required`) the server accepts an upload only with a signed Nostr
event in `Authorization: Nostr <base64 of the event JSON>`. Two event types work over HTTP:

- **Blossom** (kind 24242, BUD-01): tags `["t","upload"]`, `["expiration","<unix seconds>"]`
  and `["x","<sha256 hex of the file>"]`. If the event has `server` tags, one must match the
  server's hostname.
- **NIP-98** (kind 27235): tags `["u","<exact upload URL>"]`, `["method","POST"]` and
  `["payload","<sha256 hex of the file>"]`. `created_at` must be within 60 seconds of the
  server clock.

Both event types are checked against one base URL: `PUBLIC_URL` when set, otherwise the request
scheme and `Host` header (which follow `TRUST_PROXY`). Production deployments should set
`PUBLIC_URL` to the base URL clients use; without it the server logs a startup warning.

An auth event can be reused until it expires, for the same file bytes only. A Blossom event
without a `server` tag is accepted by any server; add a `server` tag to bind it to one. The
bundled page adds a `server` tag for its own hostname.

Every check that does not need the file (header, signature, time window, tags, URL, method and
allowlist) runs before the upload body is read; a request that fails them is refused without
reading the body. If the `isAllowed` hook throws or rejects, the upload gets `500` (over
WebSocket, `code: 500`) and the error is logged.

The server recomputes the event id, verifies the signature, requires lowercase hex, checks the
time window, and hashes the uploaded file itself: the `x` or `payload` tag must equal that
hash. The hash is of the file bytes, not of the multipart body. The WebSocket `upload` message
accepts Blossom events only, in `data.authorization`.

Missing or invalid auth gets `401` (over WebSocket, an error message with `code: 401`). To
limit who may upload, set `UPLOAD_ALLOWED_PUBKEYS` to a comma separated list of hex pubkeys,
or pass a hook when you embed the server; a valid event from any other key gets `403`:

```js
import { AppServer } from 'nostr-ipfs-file-store';

const app = AppServer.getInstance({ isAllowed: async (pubkey) => myMembers.has(pubkey) });
await app.start(3000);
```

When both are set, a key must pass both. `UPLOAD_AUTH=off` accepts anonymous uploads as
in 2.x and logs one warning at startup. Any other value stops the server at startup.

The bundled page signs uploads with a NIP-07 browser extension (`window.nostr`). Without one it
shows a message that the server only accepts signed uploads.

Example client in Node (the key is generated at runtime here; use your own signer):

```js
import { generateKeyPair, finalizeEvent } from 'nostr-crypto-utils';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = readFileSync('avatar.png');
const kp = await generateKeyPair();
const now = Math.floor(Date.now() / 1000);
const x = createHash('sha256').update(file).digest('hex');
const event = await finalizeEvent({
  kind: 24242,
  created_at: now,
  tags: [['t', 'upload'], ['x', x], ['expiration', String(now + 60)]],
  content: 'Upload avatar.png',
}, kp.privateKey);

const form = new FormData();
form.append('file', new Blob([file]), 'avatar.png');
const res = await fetch('http://127.0.0.1:3000/upload', {
  method: 'POST',
  body: form,
  headers: { Authorization: 'Nostr ' + Buffer.from(JSON.stringify(event)).toString('base64') },
});
console.log(res.status, await res.json());
```

## Nostr Integration

The profile routes (not mounted in 2.0.0) are designed around Nostr for authentication and profile management. They expect users to have:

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

### What the server enforces (3.0.0)

- **Upload authentication**: a signed Nostr event bound to the file is required by default.
  See [Upload authentication](#upload-authentication).

- **Security headers** from Helmet on every response, including a Content Security Policy.
  Scripts may only come from the server itself (no inline scripts, no script CDNs); styles
  and fonts may also come from cdnjs.cloudflare.com for the icon font. The bundled page in
  `dist/public` is served from inside the package, wherever the process is started.
  Change the policy in `src/security.ts` if you serve your own UI.
- **CORS**: only origins listed in `ALLOWED_ORIGINS` get CORS headers. When it is unset, only
  the server's own origin is allowed. There is no wildcard. The WebSocket handshake follows
  the same rule, so a page on another origin cannot open a socket. Origins are compared after
  normalising (scheme, lower case host, port, no trailing slash); invalid entries are ignored
  with a warning at startup. Same origin means the same scheme and `Host` header.
- **Cross origin writes are refused**: any request other than GET, HEAD or OPTIONS that carries
  an `Origin` header that is not allowed gets `403` before the body is read, so a page on
  another site cannot post an upload through a plain form. Requests with no `Origin` (curl,
  server to server) are still accepted.
- **Rate limits** per client IP on every HTTP route. Uploads have a tighter limit, and HTTP
  uploads and WebSocket `upload` messages share one per IP budget. Over the limit HTTP answers
  `429` with a JSON error and WebSocket sends an error message with `code: 429`.
- **WebSocket limits**: a per IP and a global cap on open connections (the handshake is refused
  with 429 or 503), a per connection message cap (the socket is closed with code 1008), and a
  maximum message size that fits a 10 MB file in base64 (larger messages close with 1009).
- **CID validation** on `GET /ipfs/:cid` before IPFS is touched. Invalid input gets `400`
  and is never echoed back.
- **Upload type checks by content**: over HTTP and WebSocket the file's first bytes decide its
  type. The declared mimetype is ignored. Types outside `ALLOWED_FILE_TYPES` get `415`. Files
  over 10 MB get `413`. The check reads the file header only, so a polyglot file with a valid
  header (for example a PNG header followed by other content) passes.
- `GET /ipfs/:cid` returns JSON metadata only and never serves file content. If you put an IPFS
  gateway in front of the stored files, make it send `X-Content-Type-Options: nosniff` and a
  `Content-Disposition` header.
- **Startup**: if the port is taken the server prints one line and exits with code 1.
  SIGTERM and SIGINT close the WebSocket and HTTP servers before exit.

| Variable | Default | Meaning |
| --- | --- | --- |
| `UPLOAD_AUTH` | `required` | `required` or `off`. `off` accepts anonymous uploads and logs a warning |
| `UPLOAD_ALLOWED_PUBKEYS` | unset (any valid signer) | Comma separated hex pubkeys allowed to upload |
| `PUBLIC_URL` | unset (request scheme and `Host`) | Base URL for NIP-98 `u` tags and Blossom `server` tags. Set it in production |
| `ALLOWED_ORIGINS` | unset (same origin only) | Comma separated origins allowed by CORS and WebSocket |
| `ALLOWED_FILE_TYPES` | `image/jpeg,image/png,image/gif,image/webp,application/pdf` | Allowed upload types, detected by content. Only these five can be detected |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window in milliseconds |
| `RATE_LIMIT_MAX` | `100` | HTTP requests per IP per window, all routes |
| `UPLOAD_RATE_LIMIT_MAX` | `20` | Uploads per IP per window, HTTP and WebSocket combined |
| `WS_MAX_MESSAGES_PER_MINUTE` | `30` | WebSocket messages per connection per minute |
| `WS_MAX_CONNECTIONS_PER_IP` | `5` | Open WebSocket connections per client IP |
| `WS_MAX_CONNECTIONS` | `200` | Open WebSocket connections in total |
| `TRUST_PROXY` | unset | Proxies to trust for `X-Forwarded-For` and `X-Forwarded-Proto` (`true`, a hop count, or addresses such as `loopback`). Unset means the headers are ignored |

**Behind a reverse proxy**: set `ALLOWED_ORIGINS` to your public origin(s) and set
`TRUST_PROXY`. Without `ALLOWED_ORIGINS` the same origin check compares against the `Host`
header the server receives, which a proxy may rewrite, and without `TRUST_PROXY` every client
shares the proxy's IP for rate limits and connection caps.

**Warning about `TRUST_PROXY=true` or a hop count**: if clients can also reach the server
directly, any client can set its own IP with an `X-Forwarded-For` header and get around the per
IP limits. Use `true` or a hop count only when every connection comes through the proxy.
Otherwise set the proxy's address or `loopback`. Values `false`, `0` and `no` mean unset; an
invalid value stops the server at startup with `nostr-ipfs-file-store: invalid TRUST_PROXY value`.
`X-Forwarded-Proto` is used only when the direct peer is a trusted proxy.

Not yet done: rate limits are kept in memory, so they reset on restart and are not shared
between processes.

### General advice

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


---

## Support

☕ If this project saved you time or taught you something, you can [buy me a coffee](https://buymeacoffee.com/vveerrgg). Built and shared freely by [@vveerrgg](https://github.com/vveerrgg).

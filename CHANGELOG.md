# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-07

This release rebuilds the package so it installs from npm and runs on current Node.js and current dependencies. Version 1.0.1 could not be installed from the registry because it depended on a local folder.

### Known gaps
- The server does not yet mount the upload hardening (CID validation, file type checks by
  content), the profile routes, Helmet or rate limiting, and allows any CORS origin. Run it
  behind a reverse proxy you control until these are wired in.
- A development key profile was committed in `.keys/nostr_profile.json` in earlier versions.
  It is no longer tracked; treat that key as public and do not use it.

### Changed
- Every dependency moved to its current major version, including Express 5, Multer 2, Helmet 8, express-rate-limit 8, Zod 4, ioredis 6, winston-daily-rotate-file 5 and uuid 14.
- Nostr signing, verification, event hashing and public key checks now use the current `nostr-crypto-utils` (0.9.x) instead of the old scoped 0.1.x build.
- The IPFS client moved from the retired `ipfs-http-client` to its successor, `kubo-rpc-client`. File sizes and timestamps reported by the node are converted to plain numbers.
- The WebSocket server now uses `ws` directly and attaches to the app's own HTTP server, so HTTP and WebSocket share one port. It keeps the same behaviour: a 30 second heartbeat that drops unresponsive clients, and the same message, error and close handling.
- Importing the package no longer starts a server. The server starts only when `dist/server.js` is run directly or `AppServer.getInstance().start()` is called.
- Node.js 20 or newer is required. The start scripts no longer pass the removed `--experimental-specifier-resolution` flag.
- The TypeScript build uses NodeNext module resolution and TypeScript 7.
- Tests run on Vitest instead of Jest.
- The helper scripts in `scripts/` use `nostr-crypto-utils` for key encoding instead of `nostr-tools`.
- The `license` field in package.json now says MIT, matching the LICENSE file.

### Added
- `exports`, `types` and `files` fields in package.json, so the published package contains only the built server, the default avatar and docs.
- Tests for Nostr key validation and signing, and a test that the main entry imports cleanly when Redis and IPFS are not configured.

### Removed
- The local `file:` dependency that made 1.0.1 uninstallable.
- Unused dependencies: `@noble/curves`, `@noble/hashes`, `@noble/secp256k1`, `form-data`, `nostr-auth-middleware`, `nostr-nsec-seedphrase`, `nostr-websocket-utils`, and the `nostr-tools` peer dependency.
- `copyfiles`, replaced by a built-in Node copy step.
- Build and ops tools (`pm2`, `@types/*`) no longer install for users; they are dev dependencies now.
- The `lint`, `format` and `init-assets` scripts, which pointed at tools or files that were not present.

## [1.0.1]

- Security patch: CID validation and magic byte file type checks on upload. These were
  added in `src/routes/upload.ts` and `src/config/security.config.ts`, but the server never
  mounted them, so they were not in effect in 1.0.1 and are still not in effect in 2.0.0.

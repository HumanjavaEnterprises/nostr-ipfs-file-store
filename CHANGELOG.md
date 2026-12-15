# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Minimum Node.js is now 24.24.0 (Node security release 2026-12-07). Tested locally on Node 24 and 26.

## [3.0.0] - 2026-12-09

### Upgrading from 2.x
Uploads now need a signed Nostr auth event. To keep the old anonymous behaviour, set
`UPLOAD_AUTH=off`. Otherwise sign uploads as described in the README (Upload authentication),
and set `PUBLIC_URL` in production.

### Breaking
- **Node.js 22.12 or newer is required** (`engines`). Node 20 is past end of life. CI now runs on Node 22, 24 and 26.
- Uploads need a signed Nostr auth event by default, over HTTP (`POST /upload`) and over the
  WebSocket `upload` message. Without one the server answers `401`. To keep the old anonymous
  behaviour set `UPLOAD_AUTH=off`; the server then logs one warning at startup. Any value other
  than `required` or `off` stops the server at startup.
- A `PUBLIC_URL` that is not an http(s) URL stops the server at startup with one clear line.

### Security
- Upload authentication with Blossom (kind 24242, BUD-01) and NIP-98 (kind 27235) events in
  `Authorization: Nostr <base64 event>`. The server recomputes the event id, verifies the
  signature, accepts only lowercase hex, checks expiration and clock skew, and requires the
  `x` (Blossom) or `payload` (NIP-98) tag to equal the sha256 of the uploaded file. NIP-98
  events must also match the exact request URL and method. The WebSocket channel accepts
  Blossom events in `data.authorization`.
- Optional upload allowlist: `UPLOAD_ALLOWED_PUBKEYS` (hex pubkeys) and an `isAllowed(pubkey)`
  hook via `AppServer.getInstance({ isAllowed })`. A valid event from another key gets `403`.
- The IPFS repo directory (`deploy/.ipfs/`) and `dump.rdb` are no longer tracked in git and are
  ignored. The IPFS repo is created at deploy time by `ipfs init`.

- Every auth check that does not need the file runs before the upload body is read. A request
  that fails them is refused without reading the body; only the hash match runs afterwards.
  The refusal is sent with `Connection: close` and the connection is closed once it has been
  sent, so the client cannot keep streaming the declared body.
- If the `isAllowed` hook throws or rejects, the upload gets `500` with a generic error (code
  `500` over WebSocket) and the error is logged. It is never treated as allowed. Only a hook
  result of exactly `true` allows an upload, also when `UPLOAD_ALLOWED_PUBKEYS` is set.

### Added
- `PUBLIC_URL` sets the base URL for both NIP-98 `u` tags and Blossom `server` tags. Without
  it both use the request scheme and host (following `TRUST_PROXY`), and the server logs a
  startup warning when uploads require auth. HTTP and WebSocket uploads derive the base
  from the same function. `PUBLIC_URL` is normalised (lowercase host, no default port, no
  trailing slash), and the scheme and host of a NIP-98 `u` tag are compared after the same
  normalisation; the path and query must still match exactly.
- The bundled page adds a `server` tag for its own hostname to the events it signs.
- The bundled page has an upload panel that signs with a NIP-07 extension (`window.nostr`) and
  shows a plain message when none is installed. It uses no inline script.
- Tests for refused unauthenticated uploads (HTTP and WebSocket), wrong hash, expired events,
  wrong URL or method, an event reused with a different file, bad signatures, keys not on the
  allowlist, and `UPLOAD_AUTH=off`.

### Removed
- The old unused auth and hardening modules (`src/middleware/auth.middleware.ts`,
  `src/middleware/trusted-npubs.middleware.ts`, `src/services/trusted-npubs.ts`,
  `src/middleware/file-validation.middleware.ts`, `src/routes/keys.ts`, `src/routes/upload.ts`,
  `src/middleware.ts`, `src/schemas.ts`, `src/config/*`).
- Source maps and modules the server does not load are no longer in the package. The build
  compiles from `src/server.ts` only. `dist/` is no longer tracked in git.
- Source modules the server never loaded (Redis, Supabase, metrics, health, expiration, quota,
  rate limit and logger helpers under `src/services`, `src/routes`, `src/config.ts` and the
  request logger middleware) and `scripts/init-assets.ts`. `startup.sh` no longer runs a
  separate asset step; the server uploads the default avatar when it starts.
- Runtime dependencies nothing imported: `@supabase/supabase-js`, `axios`, `dotenv`, `ioredis`,
  `systeminformation`, `uuid`, `winston-daily-rotate-file` and `zod`.
- Redis: the README, `scripts/startup.sh`, `scripts/shutdown.sh`, `ecosystem.config.cjs`,
  `deploy/scripts/config.sh` and `scripts/verify-config.js` no longer start, install or check it.
- README feature claims for features the server does not have (file expiration, storage quotas,
  metrics collection) and the developer page `src/public/metrics.html`, which called a route
  that no longer exists.
- `.keys/` is ignored by git.

## [2.1.0] - 2026-12-07

### Security
- Helmet now sets security headers on every response, including a Content Security Policy
  that allows scripts only from the server itself (no inline scripts, no script CDNs).
- CORS is limited to the origins in `ALLOWED_ORIGINS`. When it is unset, only the server's own
  origin is allowed. The WebSocket handshake follows the same rule.
- Requests other than GET, HEAD and OPTIONS with an `Origin` that is not allowed get `403`
  before the body is read. Requests with no `Origin` are still accepted.
- Allowed origins and request origins are normalised before comparing. Invalid
  `ALLOWED_ORIGINS` entries are ignored with a warning. The same origin check compares scheme
  as well as host, using `X-Forwarded-Proto` only when `TRUST_PROXY` is set.
- HTTP rate limits per client IP (`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`,
  `UPLOAD_RATE_LIMIT_MAX`). Requests over the limit get `429` with a JSON error. HTTP uploads
  and WebSocket uploads share one per IP upload budget.
- WebSocket connections are capped per IP (`WS_MAX_CONNECTIONS_PER_IP`, default 5) and in
  total (`WS_MAX_CONNECTIONS`, default 200), have a message cap
  (`WS_MAX_MESSAGES_PER_MINUTE`), and a maximum message size sized for a 10 MB file in base64.
- `X-Forwarded-For` and `X-Forwarded-Proto` are trusted only when `TRUST_PROXY` is set, for
  HTTP and WebSocket alike. `X-Forwarded-Proto` counts only when the direct peer is trusted.
  `false`, `0` and `no` mean unset, `true`, `yes` and `1` mean trust all; an invalid value
  stops startup with one clear line and exit code 1.
- `GET /ipfs/:cid` validates the CID before touching IPFS and answers `400` for anything else,
  without echoing the input. Encoded path traversal such as `..%2f..%2fetc` is rejected.
- Uploads over HTTP and WebSocket are checked by file content (magic bytes), not the declared
  mimetype. Types outside `ALLOWED_FILE_TYPES` get `415`. The 10 MB limit is unchanged.

### Fixed
- The bundled page is served from inside the package. Before, the server looked for `public/`
  in the folder it was started from, so `GET /` returned 404 from an installed copy (also in
  2.0.0).

### Changed
- Only the real UI (`index.html`, its CSS and JS) ships in `dist/public`. The developer test
  pages (`metrics.html`, `websocket-test.html`), which needed inline scripts and a chart CDN,
  are no longer packaged; they stay in `src/public` for local use.
- The entry point awaits `start()`. If the port is in use, or listening fails for another
  reason, the server prints one line and exits with code 1. SIGTERM and SIGINT close the
  WebSocket and HTTP servers. `AppServer` has a new `stop()` method.
- The server listens before it uploads the default avatar, so a busy port fails fast.
- An HTTP upload over 10 MB now gets `413` instead of `400`.
- `proxy-addr` (already used by Express) is now a direct dependency, for WebSocket client IPs.
- `multiformats` is now a direct dependency (it was already installed through
  `kubo-rpc-client`) and is used to parse CIDs.

### Removed
- The duplicate "WebSocket server initialized" log line.
- `.env.production` is no longer tracked and is in `.gitignore`. It held only placeholder
  values; `.env.example` is the documented template.

### Added
- Tests for CID validation, upload type checks over HTTP and WebSocket, CORS, cross origin
  writes, origin normalisation, the shared upload limit, WebSocket connection, message and size
  caps, the 10 MB boundary, `TRUST_PROXY`, Helmet headers, and a busy port at startup. None need a running IPFS node.

### Known gaps
- The type check reads file headers only, so a polyglot file with a valid header passes.
- `GET /ipfs/:cid` returns metadata only; a gateway serving the content should send `nosniff`
  and `Content-Disposition` itself.
- No authentication on uploads. The profile routes and Nostr auth middleware are still not
  mounted.
- Rate limits are kept in memory per process and reset on restart.
- The older, unused hardening files (`src/config/security.config.ts`,
  `src/config/rate-limit.config.ts`, `src/middleware.ts`, `src/routes/upload.ts`) are still in
  the source. The server uses `src/security.ts` instead.

## [2.0.0] - 2026-12-07

This release rebuilds the package so it installs from npm and runs on current Node.js and current dependencies. Version 1.0.1 could not be installed from the registry because it depended on a local folder.

### Known gaps
- The server does not yet mount the upload hardening (CID validation, file type checks by
  content), the profile routes, Helmet or rate limiting, and allows any CORS origin. Fixed in
  2.1.0, except the profile routes.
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
  mounted them, so they were not in effect in 1.0.1 or 2.0.0. Equivalent checks are enforced from 2.1.0.

# IPFS Node Optimization Guide

> **Note (2.0.0):** this page describes routes and settings from earlier designs. The
> server in 2.0.0 mounts only `POST /upload`, `GET /ipfs/:cid`, `GET /status`, `GET /health`
> and a WebSocket on the same port. See the README and CHANGELOG.


This guide outlines the optimization strategies for the MaiQR IPFS node, specifically tailored for handling profile images and user content.

## Table of Contents
- [Pinning Strategy](#pinning-strategy)
- [Gateway Configuration](#gateway-configuration)
- [Resource Management](#resource-management)
- [Performance Tuning](#performance-tuning)
- [Caching Layer](#caching-layer)
- [Content Preprocessing](#content-preprocessing)
- [Monitoring Setup](#monitoring-setup)
- [Backup Strategy](#backup-strategy)

## Pinning Strategy

Implement a smart pinning service that manages content based on user activity:

```json
{
  "Pinning": {
    "RemoteServices": {},
    "ApiHeaders": {},
    "MaxRequestsPerMinute": 300,
    "MaxQueueSize": 100000
  }
}
```

Key features:
- Automatic pinning of active user profile images/banners
- Unpinning of inactive user content after configurable period
- Cache management for frequently accessed content

## Gateway Configuration

Optimize gateway settings for MaiQR's specific needs:

```json
{
  "Gateway": {
    "HTTPHeaders": {
      "Access-Control-Allow-Methods": ["GET"],
      "Access-Control-Allow-Origin": ["https://maiqr.app"],
      "Cache-Control": ["public, max-age=31536000, immutable"]
    },
    "DeserializedResponses": true
  }
}
```

## Resource Management

Configure storage limits and garbage collection:

```json
{
  "Datastore": {
    "StorageMax": "50GB",
    "StorageGCWatermark": 90,
    "GCPeriod": "1h"
  }
}
```

## Performance Tuning

Optimize network and connection settings:

```json
{
  "Swarm": {
    "ConnMgr": {
      "LowWater": 100,
      "HighWater": 400,
      "GracePeriod": "20s"
    },
    "EnableAutoRelay": true
  }
}
```

## Caching Layer

Implement two-tier caching:

```typescript
const cacheConfig = {
  memory: {
    max: 1000,  // number of items
    maxAge: 1000 * 60 * 60  // 1 hour
  },
  disk: {
    max: 5000,  // number of items
    maxAge: 1000 * 60 * 60 * 24  // 24 hours
  }
}
```

## Content Preprocessing

Optimize images before IPFS storage:

```typescript
async function optimizeForIPFS(imageBuffer: Buffer) {
  return sharp(imageBuffer)
    .resize(800, 800, { fit: 'inside' })
    .webp({ quality: 80 })
    .toBuffer();
}
```

## Monitoring Setup

Implement key metrics:

```typescript
const metrics = {
  pinned_items: new Gauge({
    name: 'ipfs_pinned_items',
    help: 'Number of pinned items'
  }),
  storage_used: new Gauge({
    name: 'ipfs_storage_used_bytes',
    help: 'Storage space used in bytes'
  }),
  gateway_latency: new Histogram({
    name: 'ipfs_gateway_latency_seconds',
    help: 'Gateway response time'
  })
}
```

## Backup Strategy

Regular maintenance tasks:

```bash
# Daily backup script
ipfs pin ls --type=recursive > pinset_backup.txt
ipfs repo gc  # Clean up unpinned objects
tar -czf ipfs_data_$(date +%Y%m%d).tar.gz ~/.ipfs
```

## Implementation Notes

- Monitor storage usage and adjust garbage collection parameters as needed
- Regularly review pinned content and adjust retention policies
- Keep track of gateway performance metrics
- Update cache sizes based on usage patterns

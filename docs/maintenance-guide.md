# Maintenance Guide

## Overview

This guide outlines regular maintenance procedures for the IPFS File Store service.

## Daily Tasks

### 1. Health Checks
Monitor the service health through the enhanced health endpoints:

```bash
# Check IPFS node health
curl http://localhost:5001/health/ipfs

# Check peer connections
curl http://localhost:5001/health/peers

# Check repository status
curl http://localhost:5001/health/repo

# Review logs for errors
pm2 logs ipfs-store --lines 100
```

Health endpoint responses:
```json
// /health/ipfs response
{
  "status": "healthy",
  "version": "0.12.0",
  "repoSize": "1.2GB",
  "storageMax": "10GB"
}

// /health/peers response
{
  "status": "healthy",
  "peerCount": 15,
  "connectedPeers": ["peer1", "peer2", "..."]
}

// /health/repo response
{
  "status": "healthy",
  "numObjects": 1234,
  "repoSize": "1.2GB",
  "storageMax": "10GB",
  "version": "12"
}
```

### 2. Backup Verification
```bash
# Verify latest backup
./deploy/scripts/verify-backup.sh

# Check backup space usage
du -sh /opt/backups/ipfs-store/*
```

## Weekly Tasks

### 1. Resource Cleanup
```bash
# Clean up temporary files
./scripts/cleanup.sh

# Verify IPFS garbage collection
ipfs repo gc
```

### 2. Performance Monitoring
- Review system metrics
- Check resource usage trends
- Analyze response times
- Monitor disk space usage

## Monthly Tasks

### 1. Security Updates
```bash
# Update dependencies
npm audit
npm update

# Review and apply system updates
sudo apt update
sudo apt upgrade
```

### 2. Key Rotation
- Review and rotate API keys
- Update SSL certificates if needed
- Verify key permissions

### 3. Configuration Review
- Review environment variables
- Check rate limits
- Verify backup retention policies
- Update CORS settings if needed

## Quarterly Tasks

### 1. Performance Optimization
- Analyze IPFS node performance
- Review and optimize caching
- Check database indexes
- Tune system parameters

### 2. Security Audit
- Review access logs
- Check for unauthorized access attempts
- Verify firewall rules
- Test backup restoration

### 3. Documentation Update
- Update deployment guides
- Review API documentation
- Update troubleshooting guides
- Document new procedures

## Emergency Procedures

### 1. Service Recovery
```bash
# Stop service
sudo systemctl stop ipfs-store

# Backup current state
./deploy/scripts/backup.sh emergency

# Restore from last known good backup
./deploy/scripts/restore.sh <backup-date>

# Start service
sudo systemctl start ipfs-store
```

### 2. Data Recovery
```bash
# Check IPFS data integrity
ipfs repo verify

# Repair if needed
ipfs repo repair
```

### 3. Incident Response
1. Document the incident
2. Identify root cause
3. Implement fixes
4. Update procedures
5. Create post-mortem report

## Monitoring Setup

### 1. System Metrics
- CPU usage
- Memory utilization
- Disk I/O
- Network traffic

### 2. Application Metrics
- Request rate
- Response times
- Error rates
- Active connections

### 3. IPFS Metrics
- Node connections
- Pinned items
- Storage usage
- Bandwidth usage

## Automation

Automated maintenance tasks are configured in:
```bash
# Cron jobs
crontab -l

# Systemd timers
systemctl list-timers
```

## Reporting

Generate maintenance reports:
```bash
# Daily summary
./scripts/generate-report.sh daily

# Monthly detailed report
./scripts/generate-report.sh monthly
```

## File Expiration Management

The service now includes automatic file expiration management. Monitor its operation:

```bash
# Check expiration service logs
pm2 logs ipfs-store --lines 100 | grep "Expiration"

# View current expiration configuration
cat .env | grep EXPIRATION

# Manual cleanup (if needed)
curl -X POST http://localhost:5001/api/maintenance/cleanup
```

Configuration options in .env:
```bash
ENABLE_FILE_EXPIRATION=true
FILE_EXPIRATION_DAYS=90
CLEANUP_INTERVAL_HOURS=24
KEEP_PINNED_FILES=true
```

## Performance Monitoring

New performance monitoring endpoints provide insights into service operation:

```bash
# Check upload performance metrics
curl http://localhost:5001/metrics/uploads

# Check IPFS node performance
curl http://localhost:5001/metrics/ipfs

# Check memory usage
curl http://localhost:5001/metrics/memory
```

## Troubleshooting

### Common Issues

#### 1. IPFS Connection Issues
```bash
# Check IPFS daemon status
curl http://localhost:5001/api/v0/id

# Verify IPFS configuration
cat .env | grep IPFS_

# Restart IPFS connection
curl -X POST http://localhost:5001/api/maintenance/reconnect
```

#### 2. File Upload Failures
```bash
# Check upload logs
pm2 logs ipfs-store --lines 100 | grep "Upload"

# Verify file size limits
cat .env | grep MAX_FILE_SIZE

# Check IPFS storage space
curl http://localhost:5001/health/repo
```

#### 3. Expiration Service Issues
```bash
# Check expiration service status
curl http://localhost:5001/health/expiration

# View expiration logs
pm2 logs ipfs-store --lines 100 | grep "Expiration"

# Manual cleanup trigger
curl -X POST http://localhost:5001/api/maintenance/cleanup
```

## Contact Information

For emergency support:
- Primary: [contact@maiqr.app](mailto:contact@maiqr.app)
- Secondary: System administrator on call

## References

- [IPFS Documentation](https://docs.ipfs.io/)
- [PM2 Documentation](https://pm2.keymetrics.io/docs/usage/quick-start/)
- [Node.js Best Practices](https://github.com/goldbergyoni/nodebestpractices)

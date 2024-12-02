#!/bin/bash

echo "🛑 Shutting down IPFS Profile Store..."

# Stop PM2 process
echo "Stopping PM2 process..."
pm2 stop ipfs-profile-store

# Kill any running IPFS daemon
echo "Stopping IPFS daemon..."
pkill -f ipfs

# Remove PM2 process from list
echo "Cleaning up PM2..."
pm2 delete ipfs-profile-store

echo "✅ Shutdown complete!"

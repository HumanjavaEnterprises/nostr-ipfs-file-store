#!/bin/bash

echo "🚀 Starting IPFS Profile Store Development Environment..."

# Build the project
echo "Building TypeScript..."
npm run build

# Create logs directory if it doesn't exist
mkdir -p logs

# Clean up old compressed logs if they exist
echo "Cleaning up old logs..."
find logs -name "*.gz" -mtime +15 -exec rm {} \;

# Start IPFS daemon if not running
if ! pgrep -x "ipfs" > /dev/null
then
    echo "Starting IPFS daemon..."
    ipfs daemon &
    sleep 5  # Give IPFS daemon time to start
else
    echo "IPFS daemon already running..."
fi

# Start the application with PM2
echo "Starting application with PM2..."
cd ..  # Move to parent directory
echo "Current directory: $(pwd)"

# Clean up any existing process
pm2 delete ipfs.noster-file-store 2>/dev/null || true

# Start with ecosystem config
NODE_ENV=development pm2 start ecosystem.config.cjs

# Ensure PM2 saves the current process list
pm2 save

cd - # Return to previous directory

# Wait for server to be ready (try for 30 seconds)
echo "Waiting for server to be ready..."
max_attempts=30
attempt=1
while [ $attempt -le $max_attempts ]; do
    if curl -s http://localhost:3001/health | grep -q "healthy"; then
        echo "✅ Server is up and healthy!"
        break
    fi
    echo "Attempt $attempt/$max_attempts: Server not ready yet..."
    sleep 1
    attempt=$((attempt + 1))
done

if [ $attempt -gt $max_attempts ]; then
    echo "❌ Server failed to start properly within 30 seconds"
    echo "Check logs with: pm2 logs ipfs.noster-file-store"
    exit 1
fi

echo "📊 View process status with: pm2 status"
echo "📜 View logs with: pm2 logs ipfs.noster-file-store"
echo "🔄 Monitor processes with: pm2 monit"

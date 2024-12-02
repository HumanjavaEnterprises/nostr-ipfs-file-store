#!/bin/bash

echo "🚀 Starting IPFS Profile Store Development Environment..."

# Build the project
echo "Building TypeScript..."
npm run build

# Create logs directory if it doesn't exist
mkdir -p logs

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
echo "Checking if server.js exists:"
ls -l dist/server.js || echo "server.js not found!"

pm2 delete ipfs-profile-store 2>/dev/null || true  # Clean up any existing process
NODE_OPTIONS="--experimental-specifier-resolution=node" pm2 start npm --name "ipfs-profile-store" -- run start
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
    echo "Check logs with: pm2 logs ipfs-profile-store"
    exit 1
fi

echo "✨ Development environment is ready!"
echo "📝 View logs with: pm2 logs ipfs-profile-store"
echo "📊 Monitor with: pm2 monit"
echo "⛔ To shut down, run: ./scripts/shutdown.sh"

# Show current status
pm2 list

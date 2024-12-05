#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Environment file
ENV_FILE="$PROJECT_ROOT/.env"
KEYS_DIR="$PROJECT_ROOT/.keys"
PROFILE_FILE="$KEYS_DIR/nostr_profile.json"

# Check if PM2 is installed globally
if ! command -v pm2 &> /dev/null; then
    echo -e "${YELLOW}Installing PM2 globally...${NC}"
    npm install -g pm2
fi

# Check if .env exists, if not create from example
if [ ! -f "$ENV_FILE" ]; then
    echo -e "${YELLOW}Creating .env file from example...${NC}"
    cp "$PROJECT_ROOT/.env.example" "$ENV_FILE"
fi

# Check if keys directory exists
if [ ! -d "$KEYS_DIR" ]; then
    echo -e "${YELLOW}Creating .keys directory...${NC}"
    mkdir -p "$KEYS_DIR"
fi

# Generate keys if they don't exist
if [ ! -f "$PROFILE_FILE" ]; then
    echo -e "${YELLOW}Generating new Nostr profile...${NC}"
    "$SCRIPT_DIR/generate-keys.sh" --env development
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
    echo -e "${YELLOW}Installing dependencies...${NC}"
    cd "$PROJECT_ROOT" && npm install
fi

# Build the project
echo -e "${GREEN}Building the project...${NC}"
cd "$PROJECT_ROOT" && npm run build

# Create logs directory if it doesn't exist
mkdir -p "$PROJECT_ROOT/logs"

# Stop any existing processes
echo -e "${YELLOW}Stopping existing processes...${NC}"
pm2 stop all >/dev/null 2>&1
pm2 delete all >/dev/null 2>&1

# Start services in order with proper delays
echo -e "${GREEN}Starting services...${NC}"

# 1. Start Redis
echo -e "${YELLOW}Starting Redis...${NC}"
pm2 start ecosystem.config.cjs --only redis-server
sleep 5  # Wait for Redis to fully start

# 2. Start IPFS daemon
echo -e "${YELLOW}Starting IPFS daemon...${NC}"
pm2 start ecosystem.config.cjs --only ipfs-daemon
sleep 5  # Wait for IPFS to fully start

# 3. Start the main service
echo -e "${YELLOW}Starting main service...${NC}"
pm2 start ecosystem.config.cjs --only ipfs-file-serve

# Display the process status
echo -e "${GREEN}PM2 Process Status:${NC}"
pm2 list

echo -e "${GREEN}View logs with: pm2 logs${NC}"
echo -e "${YELLOW}Stop all services with: pm2 stop all${NC}"
echo -e "${YELLOW}Delete all services with: pm2 delete all${NC}"
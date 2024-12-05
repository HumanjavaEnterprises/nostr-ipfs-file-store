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

# PM2 process name
PM2_NAME="nostr-ipfs-file-store"

# Default environment
ENVIRONMENT="development"

# Parse command line arguments
while [[ "$#" -gt 0 ]]; do
    case $1 in
        --env) ENVIRONMENT="$2"; shift ;;
        *) echo -e "${RED}Unknown parameter: $1${NC}"; exit 1 ;;
    esac
    shift
done

# Function to check if PM2 is running
check_pm2() {
    if ! command -v pm2 &> /dev/null; then
        echo -e "${RED}PM2 is not installed. Please install it first:${NC}"
        echo -e "${YELLOW}npm install -g pm2${NC}"
        exit 1
    fi
}

# Function to check environment file
check_env() {
    if [ ! -f "$ENV_FILE" ]; then
        echo -e "${RED}Environment file not found at $ENV_FILE${NC}"
        if [ -f "$PROJECT_ROOT/.env.example" ]; then
            echo -e "${YELLOW}Copying .env.example to .env${NC}"
            cp "$PROJECT_ROOT/.env.example" "$ENV_FILE"
        else
            echo -e "${RED}No .env.example file found${NC}"
            exit 1
        fi
    fi

    # Check for Nostr profile
    if [ ! -f "$PROFILE_FILE" ]; then
        echo -e "${YELLOW}No Nostr profile found. Generating new profile...${NC}"
        "$SCRIPT_DIR/generate-keys.sh" --env "$ENVIRONMENT"
    fi

    # Update environment file with Nostr keys if needed
    if [ -f "$PROFILE_FILE" ]; then
        local private_key
        local public_key
        
        # Extract keys from profile
        private_key=$(jq -r '.private_key' "$PROFILE_FILE")
        public_key=$(jq -r '.public_key' "$PROFILE_FILE")
        
        # Update keys in .env file
        if grep -q "^NOSTR_PRIVATE_KEY=" "$ENV_FILE"; then
            sed -i "" "s|^NOSTR_PRIVATE_KEY=.*|NOSTR_PRIVATE_KEY=$private_key|" "$ENV_FILE"
        else
            echo "NOSTR_PRIVATE_KEY=$private_key" >> "$ENV_FILE"
        fi
        
        if grep -q "^NOSTR_PUBLIC_KEY=" "$ENV_FILE"; then
            sed -i "" "s|^NOSTR_PUBLIC_KEY=.*|NOSTR_PUBLIC_KEY=$public_key|" "$ENV_FILE"
        else
            echo "NOSTR_PUBLIC_KEY=$public_key" >> "$ENV_FILE"
        fi
    fi
}

# Function to check IPFS daemon
check_ipfs() {
    echo -e "${GREEN}Checking IPFS daemon...${NC}"
    if ! command -v ipfs &> /dev/null; then
        echo -e "${RED}IPFS is not installed. Please install it first${NC}"
        exit 1
    fi
}

# Function to check Redis
check_redis() {
    echo -e "${GREEN}Checking Redis...${NC}"
    if ! command -v redis-server &> /dev/null; then
        echo -e "${RED}Redis is not installed. Please install it first:${NC}"
        echo -e "${YELLOW}brew install redis${NC}"
        exit 1
    fi
}

# Function to check if configuration is needed
check_configuration() {
    local needs_config=false
    local needs_build=false

    # Check if .env file exists
    if [ ! -f "$ENV_FILE" ]; then
        echo -e "${YELLOW}Environment file not found.${NC}"
        needs_config=true
    fi

    # Check if node_modules exists
    if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
        echo -e "${YELLOW}Node modules not found.${NC}"
        needs_config=true
    fi

    # Check if dist directory exists and is up to date
    if [ ! -d "$PROJECT_ROOT/dist" ]; then
        echo -e "${YELLOW}Dist directory not found.${NC}"
        needs_build=true
    else
        # Check if any source file is newer than the dist directory
        if find "$PROJECT_ROOT/src" -type f -newer "$PROJECT_ROOT/dist" 2>/dev/null | grep -q .; then
            echo -e "${YELLOW}Source files have changed. Rebuilding...${NC}"
            needs_build=true
        fi
    fi

    # Run npm install if needed
    if [ "$needs_config" = true ]; then
        echo -e "${YELLOW}Installing dependencies...${NC}"
        cd "$PROJECT_ROOT"
        npm install
        needs_build=true
        echo -e "${GREEN}Dependencies installed.${NC}"
    fi

    # Build the project if needed
    if [ "$needs_build" = true ]; then
        echo -e "${YELLOW}Building project...${NC}"
        cd "$PROJECT_ROOT"
        npm run build
        echo -e "${GREEN}Build complete.${NC}"
    fi
}

# Function to setup logs
setup_logs() {
    # Create logs directory
    mkdir -p "$PROJECT_ROOT/logs"
    
    # Clean up old compressed logs
    echo -e "${GREEN}Cleaning up old logs...${NC}"
    find "$PROJECT_ROOT/logs" -name "*.gz" -mtime +15 -exec rm {} \;
}

# Function to start the service
start_service() {
    echo -e "${GREEN}Starting application with PM2...${NC}"
    cd "$PROJECT_ROOT"

    # Clean up any existing processes
    pm2 delete all 2>/dev/null || true

    # Start with ecosystem config
    NODE_ENV=$ENVIRONMENT pm2 start ecosystem.config.cjs

    # Ensure PM2 saves the current process list
    pm2 save

    # Wait for server to be ready
    echo -e "${GREEN}Waiting for server to be ready...${NC}"
    max_attempts=30
    attempt=1
    while [ $attempt -le $max_attempts ]; do
        if curl -s http://localhost:3001/api/health | grep -q "ok"; then
            echo -e "${GREEN}✅ Server is up and healthy!${NC}"
            break
        fi
        echo -e "${YELLOW}Attempt $attempt/$max_attempts: Server not ready yet...${NC}"
        sleep 2
        attempt=$((attempt + 1))
    done

    if [ $attempt -gt $max_attempts ]; then
        echo -e "${RED}❌ Server failed to start properly within 60 seconds${NC}"
        echo -e "${YELLOW}Check logs with: pm2 logs${NC}"
        exit 1
    fi
}

# Main execution
echo -e "${GREEN}🚀 Starting Nostr IPFS File Store ($ENVIRONMENT)...${NC}"

check_pm2
check_env
check_ipfs
check_redis
check_configuration
setup_logs

# Start services in the correct order
echo -e "${GREEN}Starting services...${NC}"

# Start Redis first
echo -e "${YELLOW}Starting Redis...${NC}"
pm2 start redis-server --name redis

# Start IPFS daemon
echo -e "${YELLOW}Starting IPFS daemon...${NC}"
IPFS_PATH="$PROJECT_ROOT/deploy/.ipfs" pm2 start ipfs --name ipfs-daemon -- daemon

# Wait for IPFS to be ready
echo -e "${GREEN}Waiting for IPFS to be ready...${NC}"
sleep 5

# Start the file server
start_service

echo -e "${GREEN}✅ All services started successfully!${NC}"
echo -e "${YELLOW}📊 View process status with: pm2 status${NC}"
echo -e "${YELLOW}📜 View IPFS logs with: pm2 logs ipfs-daemon${NC}"
echo -e "${YELLOW}📜 View application logs with: pm2 logs ipfs-file-serve${NC}"
echo -e "${YELLOW}🔄 Monitor processes with: pm2 monit${NC}"

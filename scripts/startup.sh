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

# Function to detect environment
detect_environment() {
    # First check command line argument
    if [ ! -z "$1" ]; then
        ENVIRONMENT="$1"
        echo -e "${GREEN}Using environment from command line: $ENVIRONMENT${NC}"
        return
    fi

    # Then check .env file
    if [ -f "$ENV_FILE" ]; then
        ENV_FROM_FILE=$(grep "^NODE_ENV=" "$ENV_FILE" | cut -d '=' -f2)
        if [ ! -z "$ENV_FROM_FILE" ]; then
            ENVIRONMENT="$ENV_FROM_FILE"
            echo -e "${GREEN}Using environment from .env file: $ENVIRONMENT${NC}"
            return
        fi
    fi

    # Default to development if not specified
    ENVIRONMENT="development"
    echo -e "${YELLOW}No environment specified, defaulting to: $ENVIRONMENT${NC}"
}

# Function to check if running with sudo (for production)
check_sudo() {
    if [ "$ENVIRONMENT" = "production" ] && [ "$EUID" -ne 0 ]; then
        echo -e "${RED}Please run with sudo privileges for production environment${NC}"
        exit 1
    fi
}

# Function to setup production environment
setup_production() {
    check_sudo
    
    # Check if credentials exist
    if [ ! -f "/opt/maiqr/credentials/.env" ]; then
        echo -e "${YELLOW}No credentials found. Running initial setup...${NC}"
        if ! ./deploy/scripts/setup-credentials.sh; then
            echo -e "${RED}Failed to setup credentials${NC}"
            exit 1
        fi
    fi
    
    # Load credentials
    if ! source ./scripts/get-credentials.sh; then
        echo -e "${RED}Failed to load production credentials${NC}"
        exit 1
    fi
}

# Parse command line arguments
while [[ "$#" -gt 0 ]]; do
    case $1 in
        --env) detect_environment "$2"; shift ;;
        *) echo -e "${RED}Unknown parameter: $1${NC}"; exit 1 ;;
    esac
    shift
done

# If no environment was set by command line, detect it
if [ -z "$ENVIRONMENT" ]; then
    detect_environment
fi

# Function to check if PM2 is running
check_pm2() {
    if ! command -v pm2 &> /dev/null; then
        echo -e "${YELLOW}Installing PM2 globally...${NC}"
        npm install -g pm2
    fi
}

# Function to check environment file
check_env() {
    if [ ! -f "$ENV_FILE" ]; then
        echo -e "${YELLOW}Creating .env file from example...${NC}"
        cp "$PROJECT_ROOT/.env.example" "$ENV_FILE"
    fi
}

# Function to check keys
check_keys() {
    # Check if keys directory exists
    if [ ! -d "$KEYS_DIR" ]; then
        echo -e "${YELLOW}Creating .keys directory...${NC}"
        mkdir -p "$KEYS_DIR"
    fi

    # Generate keys if they don't exist
    if [ ! -f "$PROFILE_FILE" ]; then
        echo -e "${YELLOW}Generating new Nostr profile...${NC}"
        "$SCRIPT_DIR/generate-keys.sh" --env "$ENVIRONMENT"
    fi
}

# Function to check dependencies
check_dependencies() {
    if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
        echo -e "${YELLOW}Installing dependencies...${NC}"
        cd "$PROJECT_ROOT" && npm install
    fi
}

# Function to setup logs
setup_logs() {
    mkdir -p "$PROJECT_ROOT/logs"
    echo -e "${GREEN}Cleaning up old logs...${NC}"
    find "$PROJECT_ROOT/logs" -name "*.gz" -mtime +15 -exec rm {} \;
}

# Function to initialize default assets
initialize_assets() {
    echo -e "${GREEN}Initializing default assets...${NC}"
    cd "$PROJECT_ROOT"
    
    # Build the project if needed
    echo -e "${YELLOW}Building project...${NC}"
    npm run build
    
    # Run the asset initialization with the correct environment
    echo -e "${GREEN}Running asset initialization in $ENVIRONMENT mode...${NC}"
    if NODE_ENV=$ENVIRONMENT node --experimental-specifier-resolution=node dist/scripts/init-assets.js; then
        echo -e "${GREEN}✅ Default assets initialized successfully${NC}"
    else
        echo -e "${RED}❌ Failed to initialize default assets${NC}"
        exit 1
    fi
}

# Function to start services
start_services() {
    echo -e "${GREEN}Starting services...${NC}"
    cd "$PROJECT_ROOT"

    # Clean up any existing processes
    echo -e "${YELLOW}Stopping existing processes...${NC}"
    pm2 stop all >/dev/null 2>&1
    pm2 delete all >/dev/null 2>&1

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
    NODE_ENV=$ENVIRONMENT pm2 start ecosystem.config.cjs --only ipfs-file-serve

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

# Run all checks
check_pm2
check_env
check_keys
check_dependencies

# Setup environment
if [ "$ENVIRONMENT" = "production" ]; then
    setup_production
fi

# Initialize everything
setup_logs
initialize_assets
start_services

# Display final status
echo -e "${GREEN}✅ All services started successfully!${NC}"
echo -e "${YELLOW}📊 View process status with: pm2 status${NC}"
echo -e "${YELLOW}📜 View logs with: pm2 logs${NC}"
echo -e "${YELLOW}🔄 Monitor processes with: pm2 monit${NC}"

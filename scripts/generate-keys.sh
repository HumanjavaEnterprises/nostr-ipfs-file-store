#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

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

# Validate environment
if [[ ! "$ENVIRONMENT" =~ ^(development|production)$ ]]; then
    echo -e "${RED}Invalid environment. Must be 'development' or 'production'${NC}"
    exit 1
fi

# Function to generate random hex string
generate_hex() {
    openssl rand -hex 32
}

# Function to generate default profile image
generate_profile_image() {
    local profile_dir="$1"
    local size=400
    local text="IPFS"
    
    # Check if convert (ImageMagick) is installed
    if ! command -v convert &> /dev/null; then
        echo -e "${RED}ImageMagick is required but not installed.${NC}"
        echo -e "${YELLOW}You can install it using: brew install imagemagick${NC}"
        return 1
    fi
    
    # Generate a simple profile image with gradient background and text
    convert -size ${size}x${size} \
        -define gradient:angle=45 \
        gradient:'#00A86B-#4B0082' \
        -gravity center \
        -pointsize 120 \
        -fill white \
        -font Helvetica-Bold \
        -draw "text 0,0 '${text}'" \
        "$profile_dir/profile.png"
    
    return 0
}

# Function to upload to IPFS
upload_to_ipfs() {
    local file_path="$1"
    local ipfs_api_url="${IPFS_API_URL:-http://localhost:3004}"
    
    # Check if curl is installed
    if ! command -v curl &> /dev/null; then
        echo -e "${RED}curl is required but not installed.${NC}"
        return 1
    fi
    
    # Check if jq is installed
    if ! command -v jq &> /dev/null; then
        echo -e "${RED}jq is required but not installed.${NC}"
        echo -e "${YELLOW}You can install it using: brew install jq${NC}"
        return 1
    fi
    
    # Upload file to IPFS
    local response
    response=$(curl -s -X POST \
        -F "file=@${file_path}" \
        "${ipfs_api_url}/api/v1/files/upload")
    
    # Extract CID from response
    if [ -n "$response" ]; then
        echo "$response" | jq -r '.cid' 2>/dev/null || echo ""
    else
        echo ""
    fi
}

# Function to setup development keys
setup_dev_keys() {
    local keys_dir="$PROJECT_ROOT/.keys"
    mkdir -p "$keys_dir"

    # Generate Nostr keypair
    echo -e "${GREEN}Generating Nostr profile...${NC}"
    local private_key
    private_key=$(generate_hex)
    
    # Generate profile image
    echo -e "${GREEN}Generating profile image...${NC}"
    if generate_profile_image "$keys_dir"; then
        local ipfs_cid
        echo -e "${GREEN}Uploading profile image to IPFS...${NC}"
        ipfs_cid=$(upload_to_ipfs "$keys_dir/profile.png")
        if [ -n "$ipfs_cid" ]; then
            echo -e "${GREEN}Profile image uploaded to IPFS: $ipfs_cid${NC}"
        else
            echo -e "${YELLOW}Failed to upload profile image to IPFS${NC}"
        fi
    else
        echo -e "${YELLOW}Failed to generate profile image${NC}"
    fi
    
    # Create profile JSON
    cat > "$keys_dir/nostr_profile.json" << EOF
{
  "private_key": "$private_key",
  "public_key": "",
  "description": "Development profile for nostr-ipfs-file-store",
  "created_at": "$(date +%Y-%m-%d)",
  "environment": "development",
  "metadata": {
    "name": "MaiQR IPFS Service",
    "about": "IPFS file storage service for MaiQR platform",
    "picture": "${ipfs_cid:+"ipfs://$ipfs_cid"}",
    "nip05": "ipfs@maiqr.app",
    "lud16": "",
    "website": "https://maiqr.app"
  }
}
EOF

    echo -e "${GREEN}Development keys generated successfully in $keys_dir${NC}"
    
    # Clean up
    [ -f "$keys_dir/profile.png" ] && rm "$keys_dir/profile.png"
}

# Function to setup production keys
setup_prod_keys() {
    echo -e "${GREEN}Generating production keys...${NC}"
    
    # Generate keys
    local private_key
    private_key=$(generate_hex)

    # Create the JSON structure that would be stored in production
    local nostr_profile
    nostr_profile=$(cat << EOF
{
  "private_key": "$private_key",
  "public_key": "",
  "description": "Production profile for nostr-ipfs-file-store",
  "created_at": "$(date +%Y-%m-%d)",
  "environment": "production"
}
EOF
)

    # In production, we would store these in a secure environment
    echo -e "${YELLOW}Production Keys (store these securely):${NC}"
    echo "Nostr Profile: $nostr_profile"
}

# Main execution
echo -e "${GREEN}Generating keys for $ENVIRONMENT environment...${NC}"

if [ "$ENVIRONMENT" = "development" ]; then
    setup_dev_keys
else
    setup_prod_keys
fi

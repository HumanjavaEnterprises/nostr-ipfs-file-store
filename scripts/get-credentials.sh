#!/bin/bash

# Default paths
CREDENTIALS_FILE="/opt/maiqr/credentials/.env"

# Function to source and export credentials
load_credentials() {
    if [ -f "$CREDENTIALS_FILE" ]; then
        # Source the credentials file
        set -a
        source "$CREDENTIALS_FILE"
        set +a
        return 0
    else
        echo "Error: Credentials file not found at $CREDENTIALS_FILE" >&2
        return 1
    fi
}

# If script is sourced, only define the function
# If script is run directly, load the credentials
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
    load_credentials
fi

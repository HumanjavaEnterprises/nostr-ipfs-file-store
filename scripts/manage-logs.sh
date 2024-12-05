#!/bin/bash

# Configuration
LOG_DIR="/var/log/ipfs-store"
BACKUP_DIR="/opt/backups/ipfs-store/logs"
MAX_LOG_AGE_DAYS=30
COMPRESS_AFTER_DAYS=7

# Ensure directories exist
mkdir -p "$LOG_DIR"
mkdir -p "$BACKUP_DIR"

# Set proper permissions
chmod 750 "$LOG_DIR" "$BACKUP_DIR"
chown ipfs-store:ipfs-store "$LOG_DIR" "$BACKUP_DIR"

# Function to compress old logs
compress_old_logs() {
    find "$LOG_DIR" -type f -name "*.log" -mtime +"$COMPRESS_AFTER_DAYS" ! -name "*.gz" -exec gzip {} \;
}

# Function to backup logs
backup_logs() {
    local date_suffix=$(date +%Y%m%d)
    local backup_file="$BACKUP_DIR/logs_backup_$date_suffix.tar.gz"
    
    tar -czf "$backup_file" -C "$LOG_DIR" .
    
    # Set proper permissions on backup file
    chmod 640 "$backup_file"
    chown ipfs-store:ipfs-store "$backup_file"
}

# Function to cleanup old logs and backups
cleanup_old_files() {
    # Remove old log files
    find "$LOG_DIR" -type f -name "*.log*" -mtime +"$MAX_LOG_AGE_DAYS" -delete
    find "$LOG_DIR" -type f -name "*.gz" -mtime +"$MAX_LOG_AGE_DAYS" -delete
    
    # Remove old backups (keep last 7 days)
    find "$BACKUP_DIR" -type f -name "logs_backup_*.tar.gz" -mtime +7 -delete
}

# Main execution
echo "Starting log management at $(date)"

echo "Compressing old logs..."
compress_old_logs

echo "Creating backup..."
backup_logs

echo "Cleaning up old files..."
cleanup_old_files

echo "Log management completed at $(date)"

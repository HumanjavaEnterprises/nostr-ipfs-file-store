module.exports = {
  apps: [{
    name: 'redis-server',
    script: 'redis-server',
    interpreter: 'none',
    cwd: '/Users/vergelevans/Library/Mobile Documents/com~apple~CloudDocs/Development/maiqr.app - complete_platform/git-src/nostr-ipfs-file-store',
    time: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    combine_logs: true,
    merge_logs: true,
    error_file: './logs/redis-error.log',
    out_file: './logs/redis-out.log',
    autorestart: true,
    max_restarts: 5,
    restart_delay: 5000,
    log_rotate_interval: '1d',
    log_rotate_max_size: '10M',
    log_rotate_keep: 15
  },
  {
    name: 'ipfs-daemon',
    script: 'ipfs',
    args: 'daemon --enable-gc',
    interpreter: 'none',
    cwd: '/Users/vergelevans/Library/Mobile Documents/com~apple~CloudDocs/Development/maiqr.app - complete_platform/git-src/nostr-ipfs-file-store',
    env: {
      IPFS_PATH: './deploy/.ipfs'
    },
    time: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    combine_logs: true,
    merge_logs: true,
    error_file: './logs/ipfs-error.log',
    out_file: './logs/ipfs-out.log',
    autorestart: true,
    max_restarts: 5,
    restart_delay: 10000,
    log_rotate_interval: '1d',
    log_rotate_max_size: '10M',
    log_rotate_keep: 15
  },
  {
    name: 'ipfs-file-serve',
    script: 'npm',
    args: 'start',
    cwd: '/Users/vergelevans/Library/Mobile Documents/com~apple~CloudDocs/Development/maiqr.app - complete_platform/git-src/nostr-ipfs-file-store',
    instances: 1,
    exec_mode: 'fork',
    watch: ['./dist'],
    ignore_watch: ['node_modules', 'logs'],
    env: {
      NODE_ENV: 'development',
      PORT: 3001
    },
    env_production: {
      NODE_ENV: 'production',
      PORT: 3001
    },
    time: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    combine_logs: true,
    merge_logs: true,
    error_file: './logs/error.log',
    out_file: './logs/out.log',
    max_memory_restart: '1G',
    autorestart: true,
    max_restarts: 10,
    restart_delay: 4000,
    log_rotate_interval: '1d',    // Rotate logs daily
    log_rotate_max_size: '10M',   // Rotate when size exceeds 10MB
    log_rotate_keep: 15,          // Keep last 15 rotated files
    wait_ready: true,             // Wait for ready event
    listen_timeout: 10000,        // Wait 10s for the app to send ready signal
    kill_timeout: 5000            // Give the app 5s to stop gracefully
  }]
};

module.exports = {
  apps: [{
    name: 'ipfs-profile-store',
    script: './dist/server.js',
    instances: 1,
    exec_mode: 'cluster',
    watch: ['dist'],
    ignore_watch: ['node_modules', 'logs'],
    node_args: '--experimental-specifier-resolution=node --experimental-json-modules',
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
    error_file: 'logs/error.log',
    out_file: 'logs/out.log',
    max_memory_restart: '1G',
    autorestart: true,
    max_restarts: 10,
    restart_delay: 4000,
    // Log rotation configuration
    log_rotate_interval: '1d',    // Rotate logs daily
    log_rotate_max_size: '10M',   // Rotate when size exceeds 10MB
    log_rotate_keep: 15,          // Keep last 15 rotated files
    log_rotate_compress: true     // Compress rotated logs
  }]
};

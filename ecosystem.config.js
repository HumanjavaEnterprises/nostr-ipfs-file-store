module.exports = {
  apps: [{
    name: 'ipfs-profile-store',
    script: 'src/server.js',
    watch: ['src'],
    ignore_watch: ['node_modules', 'data'],
    env: {
      NODE_ENV: 'development',
      API_PORT: 5001,      // IPFS API port
      GATEWAY_PORT: 8080,  // IPFS Gateway port
      SWARM_PORT: 4001,    // IPFS Swarm port
      IPFS_PATH: './data/ipfs'
    },
    env_production: {
      NODE_ENV: 'production',
      API_PORT: 5001,
      GATEWAY_PORT: 8080,
      SWARM_PORT: 4001
    }
  }]
};

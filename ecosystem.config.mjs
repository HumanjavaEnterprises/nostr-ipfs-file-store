export default {
  apps: [{
    name: 'ipfs-profile-store',
    script: './dist/server.js',
    watch: false,
    env: {
      NODE_ENV: 'development',
    }
  }]
}

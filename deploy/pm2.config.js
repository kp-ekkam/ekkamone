module.exports = {
  apps: [
    {
      name: 'ekkamone-api',
      script: 'src/index.js',
      cwd: '/var/www/ekkamone-server',
      instances: 1,            // increase to 'max' if you want cluster mode
      exec_mode: 'fork',
      watch: false,
      env_production: {
        NODE_ENV: 'production',
      },
      error_file: '/var/log/ekkamone/error.log',
      out_file: '/var/log/ekkamone/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      max_memory_restart: '300M',
      restart_delay: 3000,
    },
  ],
};

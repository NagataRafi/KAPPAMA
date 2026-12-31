const path = require('node:path');
const os = require('node:os');

const logDir = path.join(os.homedir(), '.pm2', 'logs');

module.exports = {
  apps: [
    {
      name: 'kappama-web',
      cwd: __dirname,
      script: '/bin/bash',
      interpreter: 'none',
      args: [
        '-c',
        'exec env CI=true WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler pages dev dist --compatibility-date=2024-01-01 --ip 127.0.0.1 --port 8788 --show-interactive-dev-session=false',
      ],
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 5000,
      exp_backoff_restart_delay: 1000,
      max_memory_restart: '512M',
      watch: false,
      time: true,
      merge_logs: true,
      out_file: path.join(logDir, 'kappama-web-out.log'),
      error_file: path.join(logDir, 'kappama-web-error.log'),
    },
  ],
};

module.exports = {
  apps: [
    {
      name: "TheRecordBase",
      cwd: "/home/ubuntu/the-record-base-distro",
      script: "/home/ubuntu/the-record-base-distro/ops/pm2/start-backend.sh",
      interpreter: "none",
      env: {
        PATH: "/home/ubuntu/the-record-base-distro/.venv/bin:/usr/local/bin:/usr/bin:/bin",
        MALLOC_ARENA_MAX: "2",
        PYTHONUNBUFFERED: "1",
      },
      autorestart: true,
      max_restarts: 20,
      restart_delay: 5000,
      // Keep the optional PM2 path aligned with the 16 GB / 3 OCPU Oracle profile.
      // systemd remains the preferred hard-limit path.
      max_memory_restart: "10G",
      kill_timeout: 30000,
    },
  ],
};

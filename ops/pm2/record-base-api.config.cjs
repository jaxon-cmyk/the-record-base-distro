module.exports = {
  apps: [
    {
      name: "TheRecordBase",
      cwd: "/home/ubuntu/the-record-base-distro",
      script: "/usr/bin/bash",
      args: [
        "-lc",
        "set -a && source /etc/therecordbase/backend.env && exec /home/ubuntu/the-record-base-distro/.venv/bin/python -m uvicorn backend.server:app --host 127.0.0.1 --port 8001",
      ],
      interpreter: "none",
      env: {
        PATH: "/home/ubuntu/the-record-base-distro/.venv/bin:/usr/local/bin:/usr/bin:/bin",
      },
      autorestart: true,
      max_restarts: 20,
      restart_delay: 5000,
    },
  ],
};

module.exports = {
  apps: [
    {
      name: "record-base-api",
      cwd: "/home/ubuntu/the-record-base-distro",
      script: "/home/ubuntu/the-record-base-distro/.venv/bin/python",
      args: [
        "-m",
        "uvicorn",
        "backend.server:app",
        "--host",
        "127.0.0.1",
        "--port",
        "8001",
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

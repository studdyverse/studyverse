// Keeps the API and the website running, restarts them if they crash, and starts them after a reboot.
module.exports = {
  apps: [
    {
      name: "studyverse-api",
      cwd: "./apps/api",
      script: "pnpm",
      args: "start",
      env: { NODE_ENV: "production" },
      max_restarts: 10,
      restart_delay: 3000,
    },
    {
      name: "studyverse-web",
      cwd: "./apps/web",
      script: "pnpm",
      args: "start",
      env: { NODE_ENV: "production" },
      max_restarts: 10,
      restart_delay: 3000,
    },
  ],
};

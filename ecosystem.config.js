module.exports = {
  apps: [
    {
      name: "puppeteer-screener",
      script: "dist/index.js",
      instances: 1,
      interpreter: "/root/.bun/bin/bun",
    },
  ],
};

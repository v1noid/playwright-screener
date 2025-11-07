module.exports = {
  apps: [
    {
      name: "puppeteer-screener",
      script: "dist/index.js",
      instances: 1,
      interpreter: "/Users/v1noid/.bun/bin/bun",
    },
  ],
};

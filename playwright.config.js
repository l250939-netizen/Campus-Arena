const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: { channel: process.platform === "win32" ? "msedge" : undefined },
});

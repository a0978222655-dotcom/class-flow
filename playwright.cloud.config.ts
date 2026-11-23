import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/cloud-browser",
  outputDir: "./.qa/playwright/cloud",
  workers: 1,
  timeout: 30000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3101",
    browserName: "chromium",
    channel: process.env.CLASSFLOW_BROWSER_CHANNEL ?? "msedge",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/serve-export.mjs",
    url: "http://127.0.0.1:3101",
    reuseExistingServer: false,
    timeout: 15000,
  },
});

import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/public-browser",
  outputDir: "./.qa/playwright/public",
  workers: 1,
  timeout: 30000,
  reporter: "list",
  use: {
    baseURL: "https://classflow-coach.a0978222655.chatgpt.site",
    browserName: "chromium",
    channel: process.env.CLASSFLOW_BROWSER_CHANNEL ?? "msedge",
    headless: true,
    trace: "retain-on-failure",
  },
});

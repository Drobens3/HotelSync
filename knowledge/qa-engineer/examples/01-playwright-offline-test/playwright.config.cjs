const { defineConfig, devices } = require("@playwright/test");
const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
module.exports = defineConfig({
  testDir: ".", reporter: "list", use: { trace: "off" },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "iphone-13-chromium", use: { ...iphone, browserName: "chromium" } }, // WebKit not installed here
  ],
});

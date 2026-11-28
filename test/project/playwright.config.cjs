// Test project for the integration tests (run from this directory).
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  reporter: 'list',
  use: { launchOptions: { slowMo: Number(process.env.PLAYWRIGHT_SLOWMO ?? 0) } },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});

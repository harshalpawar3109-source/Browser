// @ts-check
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  workers: 1, // each test launches its own Electron window
  reporter: [['list']],
  use: { trace: 'off' },
});

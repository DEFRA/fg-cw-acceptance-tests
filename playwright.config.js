import fs from 'node:fs'
import { defineConfig } from '@playwright/test'

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env')
}

export default defineConfig({
  testDir: './test/playwright',
  testMatch: '**/*.spec.js',
  timeout: 120000,
  expect: {
    timeout: 10000
  },
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/playwright', open: 'never' }]
  ],
  use: {
    headless: true,
    ignoreHTTPSErrors: true,
    viewport: { width: 1920, height: 1080 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  }
})

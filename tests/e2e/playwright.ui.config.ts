import { defineConfig, devices } from '@playwright/test';

// 需求 005 的驗收（頁面整理）。用一般的 QA 環境（真實資料），不換時間。
export default defineConfig({
  testDir: './ui',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  timeout: 300_000,
  outputDir: './test-results/ui',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
  },
});

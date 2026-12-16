import { defineConfig, devices } from '@playwright/test';

// 需求 004 的驗收。測試會自己重建並切換 QA 環境的時間，所以和 tests/ 的冒煙測試分開。
export default defineConfig({
  testDir: './strategy',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  outputDir: './test-results/strategy',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
  },
});

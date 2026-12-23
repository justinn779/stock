import { defineConfig, devices } from '@playwright/test';

// 需求 007-2、007-3 的驗收（我的策略、總覽首頁）。兩個 project 都會自己重建 QA 環境：
//   live：真實資料快速跑一次（npx playwright test -c playwright.mystrategy-ui.config.ts --project live）
//   fixtures：004 的固定資料加報酬指數，完整案例（--project fixtures）
export default defineConfig({
  testDir: './mystrategy-ui',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  outputDir: './test-results/mystrategy-ui',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
  },
  projects: [
    { name: 'live', testMatch: 'live.spec.ts' },
    { name: 'fixtures', testMatch: 'overview.spec.ts' },
  ],
});

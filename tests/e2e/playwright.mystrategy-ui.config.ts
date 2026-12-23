import { defineConfig, devices } from '@playwright/test';

// 需求 007-2、007-3 的驗收（我的策略、總覽首頁），固定資料。一個 worker。
// 環境由 mystrategy-ui/setup.ts 準備：第一次完整準備並存資料庫快照，之後只還原（--last-failed 重跑也一樣）。
// 設定集中在這裡，缺值就不啟動。
const REQUIRED = ['QA_SHA256', 'STOCK_BACKEND_DIR', 'QA_ID'] as const;
const missing = REQUIRED.filter((k) => !process.env[k]);
if (missing.length) throw new Error(`缺少設定：${missing.join('、')}（見 mystrategy-ui/README.md）`);

export default defineConfig({
  testDir: './mystrategy-ui',
  testMatch: 'overview.spec.ts',
  globalSetup: './mystrategy-ui/setup.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: './test-results/mystrategy-ui/results.json' }]],
  outputDir: './test-results/mystrategy-ui/out',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
  },
});

import { defineConfig, devices } from '@playwright/test';

// 007-2、007-3 的回歸：各頁快速巡覽（tour），用目前開著的 QA 環境，不重建。一個 worker。
// live（真實資料冒煙）這次不跑，上線後抽查；要跑時加 --project live（會重建環境）。
export default defineConfig({
  testDir: './mystrategy-ui',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: './test-results/mystrategy-ui-tour/results.json' }]],
  outputDir: './test-results/mystrategy-ui-tour/out',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Taipei',
    locale: 'zh-TW',
  },
  projects: [
    { name: 'tour', testMatch: 'tour.spec.ts' },
    { name: 'live', testMatch: 'live.spec.ts' },
  ],
});

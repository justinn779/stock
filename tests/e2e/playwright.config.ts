import { defineConfig, devices } from '@playwright/test';

// 只對 QA 的 Docker 環境執行（stock-backend 的 scripts/qa-env.ps1），不進 GitHub CI。
export default defineConfig({
  testDir: './tests',
  // 測試會寫入自選股，共用同一個資料庫，不能平行跑。
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  timeout: 90_000,
  // 整組超過 2 分鐘就算失敗（需求 002 的 A7）。
  globalTimeout: 120_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:18080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

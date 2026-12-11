import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 預設（CI，或本機沒有指定 E2E_BASE_URL 時）：
 * 自己啟動一個極簡 mock API server（mock-server/server.mjs）+ `vite dev`，
 * 不依賴 stock-backend、不需要外部資料來源金鑰，確保在 GitHub Actions
 * ubuntu-latest 上也能穩定、快速跑完。
 *
 * 要對照 start-staging.ps1 啟動的本機 staging 環境（真實前後端）跑同一組
 * 冒煙測試：
 *   $env:E2E_BASE_URL = "http://localhost:4173"
 *   npx playwright test
 * 這種模式下不會啟動 mock server / vite dev，直接打已經在跑的服務，
 * 驗證的是真實資料流程。
 */
const E2E_BASE_URL = process.env.E2E_BASE_URL;
const MOCK_API_PORT = 8090;
const DEV_SERVER_PORT = 5190;
const FRONTEND_DIR = path.resolve(__dirname, '..', '..', 'frontend');

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  use: {
    baseURL: E2E_BASE_URL ?? `http://localhost:${DEV_SERVER_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'node mock-server/server.mjs',
          cwd: __dirname,
          env: { PORT: String(MOCK_API_PORT) },
          port: MOCK_API_PORT,
          reuseExistingServer: !process.env.CI,
        },
        {
          command: `npm run dev -- --port ${DEV_SERVER_PORT} --strictPort`,
          cwd: FRONTEND_DIR,
          env: { VITE_API_BASE_URL: `http://localhost:${MOCK_API_PORT}` },
          port: DEV_SERVER_PORT,
          reuseExistingServer: !process.env.CI,
        },
      ],
});

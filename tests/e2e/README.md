# QA E2E（Playwright）

依 [justinn779/stock#5](https://github.com/justinn779/stock/issues/5)，給自選股/評分卡核心流程的冒煙測試。

## 安裝

```powershell
cd tests/e2e
npm install
npx playwright install --with-deps chromium
```

## 跑法一：CI / 預設（mock API，不需要 stock-backend）

```powershell
cd tests/e2e
npm test
```

會自動啟動一個極簡 mock API server（`mock-server/server.mjs`，固定假資料、不打任何外部資料來源)，
搭配 `npm run dev` 啟動前端，兩者都在測試結束後自動關閉。這個模式不驗證真實資料，只驗證「頁面載入
+ 搜尋加入自選股 + 評分卡會正確顯示內容」這幾個 UI 行為，在 GitHub Actions ubuntu-latest + headless
環境下應該能穩定、快速（遠低於 1-2 分鐘）跑完。

## 跑法二：對照本機 staging 環境（真實前後端）

先用根目錄的 `.claude/scripts/start-staging.ps1` 啟動本機測試環境（Docker Postgres + staging
profile 後端 + 前端 preview），確認它印出的前端網址（預設 `http://localhost:4173`）後：

```powershell
cd tests/e2e
$env:E2E_BASE_URL = "http://localhost:4173"
npx playwright test
```

這種模式下不會啟動 mock server / `vite dev`，直接打已經在跑的服務，驗證的是真實資料流程。
如果本機環境沒有外部資料來源金鑰，畫面可能顯示「無資料」而不是預期的評分卡內容——這是已知限制，
不代表測試本身有問題；詳見 Issue #5 的驗收報告留言。

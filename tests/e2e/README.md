# QA E2E（Playwright）

冒煙測試：開首頁 → 搜尋並加入自選股（2454）→ 看到評分卡。只對 QA 的 Docker 環境執行，不進 GitHub CI。

需求 003 的驗收測試在 [screener/](screener/README.md)，用另一份設定檔執行，不影響這裡的冒煙測試。

## 安裝

```powershell
cd tests/e2e
npm ci
npx playwright install chromium
```

## 執行

先在 `stock-backend` 啟動全新的 QA 環境：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/qa-env.ps1 -Action up -Id <編號> -Sha256 <SHA-256>
```

再回到這裡：

```powershell
$env:E2E_BASE_URL = "http://localhost:18080"; npx playwright test
```

測試會把 2454 加進自選股，同一個環境只能跑一次；要重跑請重新執行 `-Action up`（會清空資料庫）。

## 008 好用度改善（`usability/`）

會自己用 010／006 的假報價環境重建 QA 環境、換時間（不用先 `-Action up`），所以要給 jar 的位置：

```powershell
$env:STOCK_BACKEND_DIR = "D:\project\stock-backend"; $env:QA_ID = "008"; $env:QA_SHA256 = "<SHA-256>"; npx playwright test -c playwright.usability.config.ts
```

- 首頁的「今天」依瀏覽器時間判斷，測試用 `page.clock` 固定在 QA 環境的時間。
- 每日選股清單、沒有快照欄位的舊通知紀錄用 `page.route` 換成假資料（只驗畫面規則）；條件通知是真的觸發。
- 預期值寫在 `usability/cases.ts`，依 front.md 的文字規則自己算，不引用前端的函式。
- 002～007 的既有測試已配合 008 的畫面調整（選股卡片的按鈕、個股頁不顯示總經、375px 自選股預設收合、首頁多出的「今天的選股摘要」），預期數字沒有改。

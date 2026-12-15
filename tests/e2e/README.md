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

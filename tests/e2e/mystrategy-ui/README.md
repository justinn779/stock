# 007-2、007-3 驗收（我的策略、總覽首頁）

spec 的 A1、A2、A4、A5（畫面）。A3、A6（試算引擎、容量）在 007-1 的 `tests/e2e/mystrategy/`。
兩個 project 都會自己重建 QA 環境（資料庫清空），同一時間只能跑一組。

```powershell
$env:QA_SHA256 = "<PM 給的 SHA-256>"
$env:STOCK_BACKEND_DIR = "D:\project\stock-backend-0073"   # jar 在 <這裡>\dist\<QA_ID>\app.jar
$env:QA_ID = "007-23"
npx playwright test -c playwright.mystrategy-ui.config.ts --project live       # 真實資料冒煙（每日選股第一次要補資料，較久）
npx playwright test -c playwright.mystrategy-ui.config.ts --project fixtures   # 固定資料完整案例
```

- 固定資料：004 的 base 案例＋報酬指數（`fixtures.ts`），試算 20 個選股日，資料日 2026-12-11。
- 獨立推算的只有兩項：沒有範本時首頁的大盤走勢（報酬指數的比值）、今天的選股（004 的推算，基本面與總經當作 0）。
  其他數字檢查「畫面和 API 相同」，API 的正確性由 007-1 負責。`node mystrategy-ui/precompute.ts` 可以先看推算結果。
- 範本：templates.json 是空的，所以先驗「沒有範本」的首頁，再用測試範本（`qa-short`、`qa-mid`）匯入驗策略館。
- 總覽變成第一頁之後，其他測試在 `goto('/')` 或重新整理後要先切到「個股」。

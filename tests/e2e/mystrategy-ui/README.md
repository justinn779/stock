# 007-2、007-3 驗收（我的策略、總覽首頁）

spec 的 A1、A2、A4、A5（畫面）。A3、A6（試算引擎、容量）在 007-1 的 `tests/e2e/mystrategy/`。
```powershell
$env:QA_SHA256 = "<PM 給的 SHA-256>"                      # 這三個缺一個就不啟動
$env:STOCK_BACKEND_DIR = "D:\project\stock-backend-0073"   # jar 在 <這裡>\dist\<QA_ID>\app.jar
$env:QA_ID = "007-23"
npx playwright test -c playwright.mystrategy-ui.config.ts                 # 1. 固定資料完整案例
npx playwright test -c playwright.mystrategy-ui.config.ts --last-failed   #    重跑只跑失敗的
# 2. 回歸：起一般的 QA 環境（真實來源）後
$env:E2E_BASE_URL = "http://localhost:18080"; npx playwright test         #    002 冒煙
npx playwright test -c playwright.mystrategy-ui-tour.config.ts --project tour   # 各頁快速巡覽
```

- 環境由 `setup.ts`（globalSetup）準備：第一次重建環境、跑每日選股、等快照，存成 `.snapshot/db.sql`；
  之後每次（包括 `--last-failed`）都重建環境再還原這份資料庫，不重跑每日選股。jar 換了或 `QA_REBUILD=1` 就重新準備。
- 結果存在 `test-results/mystrategy-ui/results.json`（失敗時先用它和 trace 離線比對，確定是產品問題才重跑）。
- `live.spec.ts`（真實資料冒煙）這次不跑，上線後抽查。

- 固定資料：004 的 base 案例＋報酬指數（`fixtures.ts`），試算 20 個選股日，資料日 2026-12-11。
- 獨立推算的只有兩項：沒有範本時首頁的大盤走勢（報酬指數的比值）、今天的選股（004 的推算，基本面與總經當作 0）。
  其他數字檢查「畫面和 API 相同」，API 的正確性由 007-1 負責。`node mystrategy-ui/precompute.ts` 可以先看推算結果。
- 範本：templates.json 是空的，所以先驗「沒有範本」的首頁，再用測試範本（`qa-short`、`qa-mid`）匯入驗策略館。
- 總覽變成第一頁之後，其他測試在 `goto('/')` 或重新整理後要先切到「個股」。

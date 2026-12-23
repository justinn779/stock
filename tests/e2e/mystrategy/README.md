# 需求 007-1 驗收：試算引擎

| 檔案 | 用途 |
| --- | --- |
| `oracle.ts` | 依 007 spec.md、back.md「試算規則」、api.md 的文字獨立撰寫的試算推算，不引用後端。選股沿用 004 已驗收的推算 |
| `fixtures.ts` | 004 的 base 資料，加上公司事件、報酬指數、一天漲停鎖死、一檔 10 倍股價（一股都買不起） |
| `cases.ts` | 7 組試算設定，各自涵蓋的情況由 `probe.ts` 印出確認 |
| `mystrategy.spec.ts` | L1～L9（back.md 的 QA 表）。會自己重建環境、換時間 |
| `live.ts` | 真實資料快速檢查（不是 Playwright 測試），疊 `docker-compose.real.yml`：20 天試算、512 MB、12/22 22:07 |
| `probe.ts`、`recheck.ts` | 不需要 Docker：印出推算的涵蓋情況；用上次存下的 `trial.json` 和目前的推算重新比對 |

## 執行（在 `tests/e2e`）

```powershell
$env:QA_ID = "007-1"; $env:QA_SHA256 = "<SHA-256>"; $env:STOCK_BACKEND_DIR = "<stock-backend 的 checkout>"
npx playwright test -c playwright.mystrategy.config.ts
node mystrategy/live.ts
```

## 注意

- 試算天數用 `STOCKWASH_LAB_TRIAL_DAYS=20`，spec 一載入就設定（失敗後 worker 重開也要帶到）。
- 平日 21:30 後每日選股只補當天的快照；第一次補齊要手動觸發，而且要等自動那次結束再觸發（否則會併進同一次）。
- 結果的百分比後端四捨五入到 2 位，比對容許 0.0051；逐筆是完整精度。
- 明細的 `holdingDays` 依 PM 12/23 決定：賣出日位置 − 買進日位置 + 1（買進、賣出當天都算，停牌也算）。
- 分割（SPLIT）後端只收 0050，普通股不會有分割事件，試算的分割由後端單元測試涵蓋。

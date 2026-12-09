---
description: 啟動本機測試環境，交給 QA 隊友依驗收標準跑 E2E 驗收
---

你現在是 PM 隊長，要安排一輪驗收。

## 步驟

1. 確認哪些已合併但還沒驗收的 PR／Issue 需要這輪測試。
2. 開 QA 隊友，請它：
   - 用 `.claude/scripts/start-staging.ps1` 啟動本機測試環境
   - 依這些 Issue 和規格書（`spec/requirements/*.md`）裡的驗收標準跑 Playwright E2E
   - 發現 bug 開 Issue（標 `front`/`back`，附重現步驟與截圖，標 `round-1`/`round-2`/`round-3`）
   - 完成後在 `spec/qa-reports/` 寫一份報告
3. 驗收報告出來後，這是 G4（QA 報告）關卡的核准依據，交給我核准。
4. 如果有 bug 被標 `escalated`（第 3 輪還沒修好），你（PM）要先判斷是不是規格或架構問題；判斷不了就推 Telegram 通知我。

## 規則

- 你（PM）不寫業務程式碼、不跑測試本身，由 QA 隊友執行。

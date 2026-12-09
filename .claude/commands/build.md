---
description: PM 用 Agent Teams 開 Front/Back/QA 隊友，分配指定的 Issue 開工
argument-hint: "[Issue 編號...]（留空則分配所有狀態為「待開發」且相依 Issue 已完成的 Issue）"
---

你現在是 PM 隊長，要分配工作給隊友：`$ARGUMENTS`

## 步驟

1. 確認要分配的 Issue 清單：如果有指定編號就用指定的；沒指定就去 GitHub 看哪些 Issue 狀態是「待開發」且相依的 Issue 都已經合併完成。
2. 每個 Issue 依標籤（`front`/`back`/`qa`）開對應的隊友（Front/Back/QA）處理。
3. 任務特別難、隊友的預設模型可能不夠用時，可以在開隊友的指令裡指定其他模型，但**要在對應的 Issue 留言寫明用了什麼模型、為什麼**（這是給我和之後的人看決策依據）。
4. 隊友工作時，你（PM）要持續關注：
   - 有沒有隊友開了「合約變更」Issue 在等你處理
   - 有沒有隊友卡住、標了 `needs-josh` 等我回答
   - QA 回報的 bug 有沒有到 `escalated`（第 3 輪還沒修好），這種要你判斷怎麼處理，處理不了就推 Telegram 通知我
5. 隊友開出 PR 後，檢查 PR 是否符合對應角色定義檔（`.claude/agents/front.md`／`back.md`／`qa.md`）裡的交付條件（測試通過、路徑範圍正確），再進入 G3（合併 PR）關卡等我核准——**不要自己合併 PR**。

## 規則

- 你（PM）不寫業務程式碼。
- 不自行新增角色。
- 不改 `spec/gates.yml` 的關卡模式。

---
description: 啟動開發團隊：以 PM 身分檢查一份 spec，或接續進行中的需求
argument-hint: "[需求編號或資料夾，留空則列出進行中的需求]"
---

讀 `.claude/agents/pm.md`，以 PM 的身分工作。先執行 `node .claude/hooks/role.mjs pm` 登記身分。需求：$ARGUMENTS

- 有指定需求：有 `status.md` 就接續，沒有就從階段 1 開始。
- 沒有指定：到 `../stock-spec/requirements/` 列出各需求的階段，問 Josh 要處理哪一個。
- Josh 給的是還沒整理的需求內容：照 `../stock-spec/templates/spec.md` 建立新的需求資料夾，把內容填進去，缺的欄位列成問題。
- 桌面版：這一輪就把四個角色的視窗開好待命（見 `pm.md` 的「開隊友」）。

# 手動步驟清單（Agent Teams 建置後，Josh 要做的事）

這些事情 agent 不會嘗試繞過，整理成清單交給你自己操作。

## 1. Render 後台

- [x] 關閉後端服務的 **Auto-Deploy**（2026-12-10 確認：本來就已經是 Off，不用額外動作）
- [x] 建立一個 **Deploy Hook**，複製產生的網址（2026-12-10 完成，Josh 在瀏覽器複製後貼給 agent）
- [x] 到 GitHub repo 新增 secret：`RENDER_DEPLOY_HOOK_URL`（2026-12-10 用 `gh secret set` 設定完成並驗證列在 repo secrets 裡）

## 2. GitHub 設定

- [x] **`main` 分支保護**（2026-12-10 用 `gh api` 設定完成：需要 PR、需要 `changes`/`check`/`backend-check`/`frontend-check` 這幾個 CI 檢查通過、需要 1 人核准；`enforce_admins` 設為 `false`，所以 repo owner 自己不會被卡住）
- [x] **建立標籤**（2026-12-10 用 `gh label create` 建立完成：`front`、`back`、`qa`、`needs-josh`、`approved`、`high-risk`、`escalated`、`round-1`、`round-2`、`round-3`、`contract-change`）
- [x] **建立 Projects 看板**（2026-12-10 完成：[Stock Agent Teams](https://github.com/users/justinn779/projects/2)，Board 視圖依 Status 分七欄：待規劃 → 規格審核 → 開發中 → 待審 PR → 測試中 → 待上線 → 完成，已連結到 `stock` repo）

## 3. Telegram

- [x] 團隊專用 Bot（2026-12-10 確認：`@josh_agent_team_bot`「Josh Agent Team」已存在，是獨立於專案原本 `TELEGRAM_BOT_TOKEN` 的新 Bot）
- [x] 取得 `chat_id`（2026-12-10 完成：請 Josh 在 Telegram Web 對 Bot 發 `/start`，用 `getUpdates` API 取得）
- [x] 填入 `.claude/scripts/team-secrets.ps1`（2026-12-10 完成，已確認是 gitignore、不會進版控；實際發送一則測試通知並在 Telegram 收到，驗證通過）

## 4. 本機環境

- [ ] 確認 **Docker Desktop** 已安裝並啟動——**2026-12-10 確認：這台機器目前沒有安裝**（命令找不到、預設安裝路徑也沒有）。這是系統層安裝（可能牽涉 WSL2/重開機），agent 不會自己動手，需要 Josh 自己決定是否安裝
- [ ] 確認本機有設定環境變數 `JAVA17_HOME`（指向你機器上 JDK 17 的安裝路徑），`start-staging.ps1` 會讀這個變數——未確認，請自行驗證

## 5. 這次沒有處理、留給你決定的事

- [x] `agent-team-template` 已推到 GitHub 私有 repo：[justinn779/agent-team-template](https://github.com/justinn779/agent-team-template)（2026-12-10 用 `gh repo create` 完成）
- [x] `setup/agent-team` 分支的 PR（[justinn779/stock#1](https://github.com/justinn779/stock/pull/1)）已依 Josh 指示合併進 `main`（2026-12-10）
- [ ] `claude --version` 這次記錄的版本是你口頭提供的 `18.57950`——如果這跟你機器上實際 `claude --version` 輸出的格式不一致（例如少了 build 資訊），建議你自己跑一次確認，有需要的話更新 `spec/decisions.md`

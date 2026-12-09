# 手動步驟清單（Agent Teams 建置後，Josh 要做的事）

這些事情 agent 不會嘗試繞過，整理成清單交給你自己操作。

## 1. Render 後台

- [ ] 關閉後端服務的 **Auto-Deploy**（目前 Render 透過它自己的 GitHub 整合直接監看 `main` 分支自動重新部署，改成標籤觸發後要先關掉這個，不然 `main` 還是會自動上線，跟 G5 關卡的設計衝突）
- [ ] 建立一個 **Deploy Hook**（Render 後台 → 該 Web Service → Settings → Deploy Hook），複製產生的網址
- [ ] 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增 secret：`RENDER_DEPLOY_HOOK_URL`，值貼上面複製的網址（這個 secret 是 [deploy-backend.yml](../.github/workflows/deploy-backend.yml) 會用到的）

## 2. GitHub 設定

- [ ] **`main` 分支保護**：Settings → Branches → Add rule，勾選「Require a pull request before merging」「Require status checks to pass before merging」（選 `pr-check` / `path-permission-check` 這兩個 workflow）「Require approvals」設 1 人
- [ ] **建立標籤**（Settings → Labels，或用 `gh label create`）：
  - `front`、`back`、`qa`
  - `needs-josh`
  - `approved`
  - `high-risk`
  - `escalated`
  - `round-1`、`round-2`、`round-3`
  - `contract-change`
- [ ] **建立 Projects 看板**：新增一個 Project（Board 視圖），欄位依序：`待規劃` → `規格審核` → `開發中` → `待審 PR` → `測試中` → `待上線` → `完成`

## 3. Telegram

- [ ] 建立一個**團隊專用的新 Bot**（不要沿用專案本身現有的 `TELEGRAM_BOT_TOKEN` 那個 Bot）：跟 [@BotFather](https://t.me/BotFather) 對話建立，拿到新的 bot token
- [ ] 跟新 Bot 對話一次（或把它加進你要接收通知的群組），拿到 `chat_id`（可以用 `https://api.telegram.org/bot<token>/getUpdates` 查）
- [ ] 複製 `.claude/scripts/team-secrets.example.ps1` 成 `.claude/scripts/team-secrets.ps1`（已加進 `.gitignore`，不會進版控），填入剛拿到的 `TEAM_TG_BOT_TOKEN` 與 `TEAM_TG_CHAT_ID`

## 4. 本機環境

- [ ] 確認 **Docker Desktop** 已安裝並啟動（`.claude/scripts/start-staging.ps1` 需要跑 `docker compose up -d` 啟動本機 PostgreSQL）
- [ ] 確認本機有設定環境變數 `JAVA17_HOME`（指向你機器上 JDK 17 的安裝路徑），`start-staging.ps1` 會讀這個變數

## 5. 這次沒有處理、留給你決定的事

- [ ] `agent-team-template`（`D:\project\agent-team-template`）目前只是本機 git repo，還沒推到 GitHub 私有 repo——要推的話你需要自己 `gh repo create` 或在 GitHub 網站建立，再 `git remote add` + push
- [ ] 這次的分支名稱是 `setup/agent-team`，PR 開在 `justinn779/stock`，**agent 不會自己合併這個 PR**，等你看過內容再合併
- [ ] `claude --version` 這次記錄的版本是你口頭提供的 `18.57950`——如果這跟你機器上實際 `claude --version` 輸出的格式不一致（例如少了 build 資訊），建議你自己跑一次確認，有需要的話更新 `spec/decisions.md`

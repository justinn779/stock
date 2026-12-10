# decisions.md

決策紀錄。重要決定（規格取捨、API 合約變更原因、架構選擇、模型選擇原因、上線記錄）都寫在這裡，依時間新到舊排列。隊伍斷線重開、新成員加入時，這份文件是唯一需要讀的歷史脈絡。

## 格式

```
## {{YYYY-MM-DD}} {{決定的簡述}}

- **決定**：{{做了什麼決定}}
- **原因**：{{為什麼這樣決定，有哪些取捨}}
- **相關**：{{相關的 Issue/PR 連結}}
- **核准人**：{{repo owner 名字，或「auto_promotion_rule 自動通過」}}
```

---

## 2026-12-10 手動步驟清單全部完成（除了 Docker Desktop）

- **決定**：`spec/manual-steps.md` 列的手動步驟，除了「安裝 Docker Desktop」以外全部完成——Render（Auto-Deploy 確認已關、Deploy Hook 建立、`RENDER_DEPLOY_HOOK_URL` secret 設定）、GitHub（`main` 分支保護、11 個標籤、Projects 看板）、Telegram（確認團隊 Bot 已存在、取得 chat_id、填入 `team-secrets.ps1` 並實測推播成功）、`agent-team-template` 推到 GitHub 私有 repo。這些操作由 agent 用 GitHub CLI（`gh`）、GitHub GraphQL API 與瀏覽器（沿用 Josh 已登入的 Chrome session）直接執行，過程中 Josh 明確同意「以後都要你自己操作」。
- **原因**：建置 PR 合併後，Josh 希望盡量減少自己要手動操作的步驟；過程中涉及讀取機密欄位（Render Deploy Hook 的遮罩欄位值）時，agent 的自動化嘗試被系統安全規則擋下，改由 Josh 自己複製貼上，機密本身從未被 agent 以程式化方式讀取或外洩。
- **相關**：`spec/manual-steps.md`、GitHub Secret `RENDER_DEPLOY_HOOK_URL`、[Stock Agent Teams Project](https://github.com/users/justinn779/projects/2)。
- **核准人**：Josh

## 2026-12-09 已驗證可用的 Claude Code CLI 版本

- **決定**：這次建置 Agent Teams 範本時，已驗證可用的 Claude Code CLI 版本為 `18.57950`。
- **原因**：`SETUP-PROMPT.md` 要求執行 `claude --version` 並記錄下來，當作「已驗證可用版本」的基準；建置用的 session 本身是透過桌面 App 的 Agent SDK 執行，環境裡沒有 `claude` 這個 CLI 執行檔可以直接跑，版本號改由 Josh 提供確認。
- **相關**：`SETUP-PROMPT.md` 第 1 節第 5 點。
- **核准人**：Josh

## 2026-12-09 HANDOFF.md 併入 repo，SETUP-PROMPT.md 不併入

- **決定**：`HANDOFF.md`（專案交接文件）提交進這個 PR，成為 repo 正式文件；`SETUP-PROMPT.md`（這次建置任務給 agent 的一次性指令）不提交，只留在 Josh 本機的主要工作目錄。
- **原因**：HANDOFF.md 記錄的是專案長期有效的背景資訊（技術棧、架構、已知問題），之後團隊成員與 agent 都會需要；SETUP-PROMPT.md 是對建置工程師這個角色下的一次性指令，任務完成後就沒有持續價值，留在 repo 裡反而造成雜訊，所以不進版控。
- **相關**：本次 PR（`setup/agent-team` 分支）。
- **核准人**：Josh

## 2026-12-09 agent-team-template 建在獨立的本機 repo

- **決定**：共用範本建在 `D:\project\agent-team-template`，一個跟 Stock 完全獨立的本機 git repo（目前只有 `master` 分支，尚未推到 GitHub）。
- **原因**：範本要能重複套用到之後的其他專案，不能是 Stock repo 的一部分；先在本機建好，等 Josh 確認內容後再推到 GitHub 私有 repo。
- **相關**：`SETUP-PROMPT.md` 第 2.1 節。
- **核准人**：Josh

## 2026-12-09 API 合約 v0 是「盤點現況」而非「重新設計」

- **決定**：`spec/api.md` v0 完全依現有 controller 程式碼盤點現有端點與回應型別，不做任何語義修正（例如把應該是 POST 的 `/api/*/run` 端點改掉）。有爭議的現況寫在文件最後的「已知的合約現況」區塊，留給 v1 討論。
- **原因**：v0 的目的是讓團隊有一份「目前實際行為」的共同基準，先求準確反映現況，不在建置階段順手改動合約，避免跟前端實際呼叫方式不一致。
- **相關**：`spec/api.md`。
- **核准人**：Josh（隱含：依 SETUP-PROMPT.md 指示直接執行，未另外確認）

## 2026-12-09 上線部署改為標籤觸發

- **決定**：`deploy-frontend.yml` 的觸發條件從「push main + frontend/** 變更」改為「push tag v*」；新增 `deploy-backend.yml`，同樣用 tag `v*` 觸發，呼叫 Render Deploy Hook（`RENDER_DEPLOY_HOOK_URL` secret）。
- **原因**：`SETUP-PROMPT.md` 第 4.2 節明確要求：合併到 `main` 不應該自動上線，上線（G5）要由 Josh 手動打版本標籤才觸發，跟 PR 合併（G3）分開成兩個獨立的核准關卡。
- **相關**：`.github/workflows/deploy-frontend.yml`、`.github/workflows/deploy-backend.yml`、`spec/gates.yml` 的 `G5_release`。
- **核准人**：Josh（隱含：依 SETUP-PROMPT.md 指示直接執行，未另外確認；Render 後台關閉 Auto-Deploy、建立 Deploy Hook、設定 GitHub Secret 是手動步驟，尚未完成，見交付清單）

# 規格書：001 — 拆分 repo（前端／後端／規格）

## 必填項目檢查表

- [x] 背景與目標
- [x] 範圍
- [x] 操作流程
- [x] 驗收標準
- [x] 相依性
- [x] 非功能需求
- [x] 風險與未知
- [x] API 合約影響

---

## 1. 背景與目標

目前 Stock 專案是前後端放在同一個 repo（`stock`）。導入 Agent Teams 之後，Front/Back/QA 三個隊友各自只能改自己負責的資料夾（`frontend/`、`backend/`、`tests/e2e/`），路徑權限檢查（`path-permission-check.yml`）目前是用「分支前綴 + 檔案路徑」判斷，在同一個 repo 裡可以運作，但隨著團隊規模變大、frontend/backend 各自的 CI 與發布節奏不同，拆成獨立 repo 可以讓每個角色的權限邊界在 repo 層級（而不只是 workflow 檢查層級）就固定下來，也讓 `stock-spec` 成為一個不綁定任何程式碼語言、純粹放決策與 Issue 的中立空間。

目標：把現有 `stock` repo 拆成三個獨立 repo，前端 repo 原地保留（GitHub Pages 網址不變），後端連同 git 歷史搬到新 repo，規格/合約/Issue/看板搬到另一個新 repo。

## 2. 範圍

**這次要做：**
- 現有 `stock` repo（`https://github.com/justinn779/stock.git`）保留，拿掉 `backend/`、改成只放前端程式碼，GitHub Pages 部署網址不變。
- 新建 `stock-backend` repo，把 `backend/` 的 git 歷史用 `git filter-repo`（或 `git subtree split`）搬過去，保留 commit 歷史。
- 新建 `stock-spec` repo，放 `spec/` 底下的規格書、決策紀錄、關卡設定；GitHub Issues 與 Projects 看板也搬到這個 repo（Issue 編號會重新開始，舊 Issue 在 `stock`/`stock-backend` 保留唯讀引用）。
- 列出 Render 改接 `stock-backend` 新 repo 的手動步驟。
- 列出拆完後 CI（`pr-check.yml`、`path-permission-check.yml`）、路徑權限規則、`start-staging.ps1` 要怎麼調整（三個 repo 各自需要什麼）。

**明確不做：**
- 不在這次順便改動任何業務邏輯程式碼。
- 不改變現有 API 合約（`spec/api.md` 的內容原樣搬到 `stock-spec`，版本號不變）。
- 不處理「多 repo 的 Agent Teams 要怎麼跨 repo 協作」這個更進階的問題——這次先讓三個 repo 各自獨立運作，PM 隊長手動在三個 repo 之間切換上下文。

## 3. 操作流程

1. **後端搬遷**：
   ```powershell
   git clone https://github.com/justinn779/stock.git stock-backend-tmp
   cd stock-backend-tmp
   git filter-repo --path backend/ --path-rename backend/:
   # 結果：這個本機 repo 只保留 backend/ 底下檔案的歷史，且路徑移到根目錄
   ```
   建立新 GitHub repo `stock-backend`，把上面處理過的本機 repo push 過去。
2. **規格搬遷**：
   ```powershell
   git clone https://github.com/justinn779/stock.git stock-spec-tmp
   cd stock-spec-tmp
   git filter-repo --path spec/ --path-rename spec/:
   ```
   建立新 GitHub repo `stock-spec`，push 過去。手動把現有開放的 Issue 用 `gh issue list` 匯出，在 `stock-spec` 重新開對應的 Issue（內文附上原始 Issue 連結，標記「搬自 stock#<編號>」）。
3. **前端清理**：在原本的 `stock` repo 開一個 PR，刪除 `backend/`、`spec/`（已搬到別的 repo），更新 `README.md`／`CLAUDE.md` 指向新的 `stock-backend`、`stock-spec`。CI（`deploy-frontend.yml`）不用動，GitHub Pages 網址不變。
4. **Render 改接新 repo**（手動，Render 後台操作）：
   - 到 Render 的 Web Service 設定頁，改 Build/Deploy 的 Repository 從 `stock` 改成 `stock-backend`
   - 確認原本 `deploy-backend.yml` 的 `RENDER_DEPLOY_HOOK_URL` 是否需要重新產生（搬 repo 後 Render service 連的 repo 變了，Deploy Hook 網址通常不會變，但要重新確認一次）
   - 確認環境變數（`SPRING_DATASOURCE_URL` 等）都還在，搬 repo 不會動到 Render 的環境變數設定
5. **三個 repo 各自調整 CI/路徑權限/staging 腳本**（見下方「相依性」與驗收標準）。

## 4. 驗收標準

- [ ] `stock-backend` repo 存在，`git log` 可以看到搬遷前的 commit 歷史（至少能看到搬遷前 `backend/` 相關的 commit，用 `git log --follow` 驗證）
- [ ] `stock-spec` repo 存在，`spec/api.md`、`spec/decisions.md` 等檔案內容跟搬遷前一致
- [ ] `stock`（前端）repo 的 GitHub Pages 網址不變，`npm run build` 可以正常跑
- [ ] `stock-backend` 的 `pr-check.yml` 只跑後端測試（不再有 `frontend-check` job，因為沒有 frontend 資料夾了）
- [ ] `stock`（前端）的 `pr-check.yml` 只跑前端測試
- [ ] `path-permission-check.yml` 在三個 repo 分別調整：`stock-backend` 不需要再檢查 `back/*` 分支只能改 `backend/**`（因為整個 repo 就是後端，直接檢查「有沒有改到不該改的設定檔」即可，或視情況拿掉這個 workflow）
- [ ] `start-staging.ps1` 能正確處理「後端程式碼在另一個 repo」的情況（可能需要先 clone 或假設兩個 repo 都已經在本機相鄰目錄）
- [ ] Render 後台已改接 `stock-backend`，手動觸發一次部署成功
- [ ] 這份規格書列出的所有手動步驟都已經在交付清單中列給 Josh

## 5. 相依性

- 依賴 `git filter-repo` 工具（比 `git subtree split` 更快、更乾淨，需要先安裝：`pip install git-filter-repo` 或對應套件管理工具）
- 依賴 Josh 在 GitHub 上建立兩個新 repo（`stock-backend`、`stock-spec`）的權限（這不是 agent 能做的事，開新 repo 建議 Josh 手動做或明確授權用 `gh repo create` 執行）
- 依賴 Render 後台的改接操作（手動）

## 6. 非功能需求

- 搬遷過程不能有服務中斷超過預期（後端從 Render 改接新 repo 時會有一次重新部署，預期有短暫（數分鐘）服務中斷，這是可接受的，因為這是單人使用的原型系統）
- git 歷史要盡量完整保留，不接受「直接複製檔案、重新 commit 一次」這種丟失歷史的做法

## 7. 風險與未知

- **未知**：`git filter-repo` 搬遷 `backend/` 歷史時，如果有 commit 同時改了 `frontend/` 和 `backend/`（混合 commit），搬遷後這些 commit 在新 repo 會變成「只改了一部分檔案」的 commit，歷史會變得不直觀，需要搬遷前先用 `git log --name-only` 抽查有沒有這種混合 commit，抽查結果記錄進 `spec/decisions.md`。
- **風險**：Render 改接新 repo 如果中間設定錯誤（例如忘了設定 Root Directory 之類的欄位），可能導致部署失敗；建議先在 Render 建一個新的測試 service 指向 `stock-backend` 驗證部署成功，再把正式 service 改接過去，避免正式服務中斷太久。
- **風險**：GitHub Issue 搬遷無法保留原始 Issue 編號與留言歷史（GitHub API 沒有直接「搬移 Issue 到另一個 repo」的官方功能），需要接受「新 Issue 編號 + 內文附原始連結」這種折衷做法。

## 8. API 合約影響

- [x] 這個功能不影響既有 API 合約

`spec/api.md` 原樣搬到 `stock-spec`，版本號不變（v0）。前端打後端的網址（`VITE_API_BASE_URL`）也不變，因為 Render service 本身的網址不會因為改接 repo 而改變。

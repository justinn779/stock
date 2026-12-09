# 規格書：002 — 補齊測試基礎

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

目前後端只有一個 Spring Boot context-loads 的 smoke test，前端完全沒有測試。Agent Teams 的交付條件要求 Front/Back 交付時都要附對應測試（`.claude/agents/front.md`／`back.md`），QA 要跑 Playwright E2E——但現在這些測試基礎設施（Vitest 環境、JUnit 測試慣例、Playwright 專案）都還不存在，隊友沒有東西可以依循。這份規格的目標是補齊「最小可用」的測試基礎，讓之後的功能開發可以照 Agent Teams 的規則交付測試，不是要把現有功能補到高覆蓋率。

## 2. 範圍

**這次要做：**
- 後端：為核心服務補 JUnit 單元測試，至少涵蓋 `ScoringService`（標準化評分引擎）與洗價邏輯（`washing/` 底下的核心類別）。
- 前端：建立 Vitest 測試環境（`vite.config.ts` 設定、測試腳本），並為關鍵元件補至少 1-2 個測試作為範例（例如 `WatchlistPanel` 或 `SmartOrderPanel`）。
- QA：建立 Playwright 專案（`tests/e2e/`），寫冒煙測試：開首頁 → 搜尋並加入自選股 → 看到評分卡。

**明確不做：**
- 不追求覆蓋率數字（例如不要求 80% coverage），這是補基礎設施，不是全面補測試。
- 不改動被測試的業務邏輯本身（如果測試過程中發現 bug，另開 Issue，不在這個任務裡直接修）。
- 不包含效能測試、負載測試。

## 3. 操作流程

### 後端（Back 負責）

1. 確認 `pom.xml` 已有測試相關依賴（Spring Boot 的 `spring-boot-starter-test` 通常預設含 JUnit 5 + Mockito，先確認版本相容）。
2. `ScoringService` 的測試：針對技術面/籌碼面/基本面/總經面四個維度、短/中/長三個 horizon 的評分邏輯，用 Mockito mock 掉外部資料來源（repository），驗證不同輸入組合下輸出的分數與建議是否符合預期。
3. 洗價邏輯的測試：針對多來源報價交叉比對、信心分數計算、異常值過濾的核心函式，用固定的假資料（例如兩個來源價格一致 vs 不一致）驗證輸出。
4. 跑 `./mvnw.cmd test` 確認全部通過。

### 前端（Front 負責）

1. 安裝 Vitest 相關套件（`vitest`、`@testing-library/react`、`@testing-library/jest-dom`、`jsdom`），設定 `vite.config.ts` 的 `test` 區塊。
2. 在 `package.json` 補上 `"test": "vitest run"` script。
3. 選 1-2 個元件（建議 `WatchlistPanel`、`SmartOrderPanel` 這類有明確互動邏輯的元件）寫測試，驗證基本渲染與互動（例如點擊新增、顯示錯誤訊息）。
4. 跑 `npm test` 確認全部通過。

### QA（QA 負責）

1. 安裝 Playwright（`npm init playwright@latest` 或手動設定），專案放在 `tests/e2e/`。
2. 用 `.claude/scripts/start-staging.ps1` 啟動本機測試環境。
3. 寫冒煙測試：
   - 開首頁，確認頁面載入成功（沒有 console error）
   - 用全域搜尋功能搜尋一個股票代碼並加入自選股
   - 確認該股票出現在自選股清單，且評分卡有正確顯示（不是載入中或錯誤狀態）
4. 跑測試確認通過，記錄到 `spec/qa-reports/`。

## 4. 驗收標準

- [ ] `./mvnw.cmd test` 全部通過，且包含至少 `ScoringServiceTest`（或等效命名）與洗價邏輯的測試類別，各至少 3 個測試案例（正常情況 + 至少 1 個邊界情況）
- [ ] 前端 `npm test` 可以執行並全部通過，至少有 2 個元件各有 1+ 個測試案例
- [ ] `npm run build`、`npm run lint`、`npm test` 都整合進 `pr-check.yml`（檢查 workflow 設定，前端部分原本就有 `npm test --if-present`，確認拿掉 `--if-present` 後測試真的會跑）
- [ ] `tests/e2e/` 底下有至少 1 個 Playwright 冒煙測試，且能用 `start-staging.ps1` 啟動的本機環境成功跑過
- [ ] `spec/qa-reports/` 有一份這次驗收的報告

## 5. 相依性

- 依賴 `start-staging.ps1`、Docker Desktop 已經能正常運作（這是 `agent-team-template` 套用時的既有需求，不是這個任務新增的）
- 前端測試依賴新增的 npm 套件（會增加 `package-lock.json` 的變更，Back/Front 的 PR 檢查要能處理這個變更）

## 6. 非功能需求

- 新增的測試不能明顯拖慢 CI 時間（單元測試應該在數秒到數十秒內跑完；E2E 冒煙測試控制在 1-2 分鐘內）
- 測試要能在 CI（GitHub Actions ubuntu-latest）環境穩定跑過，不能只在本機能跑（特別是 Playwright 測試要注意 headless 模式、等待時機）

## 7. 風險與未知

- **未知**：`ScoringService` 目前的實作有沒有容易 mock 的邊界（例如是否直接注入 repository，還是中間有靜態方法呼叫），如果耦合度高，可能需要先做小範圍重構才能寫測試——這種情況下開一個「合約變更」等級的討論（不是 API 合約，是「測試需要的最小重構範圍」），交給 PM 判斷要不要先做重構。
- **風險**：Playwright E2E 依賴外部資料來源（Alpaca/Fugle/TWSE 等）在本機測試環境大多沒有金鑰，可能導致畫面顯示「無資料」而不是預期的評分卡內容，需要確認 staging 環境是否要注入測試用的假資料或 mock，否則冒煙測試可能測不到真正有意義的畫面。
- **風險**：前端目前沒有任何測試慣例（沒有 `*.test.tsx` 檔案），第一次建立測試環境可能會跟現有元件的寫法（例如 context、hook 的用法）有摩擦，需要預留一點時間除錯環境設定本身，不只是寫測試案例。

## 8. API 合約影響

- [x] 這個功能不影響既有 API 合約

這個任務只是補測試基礎設施，不改動任何 API 行為。

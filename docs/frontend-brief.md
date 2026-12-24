# 前端專案簡介

給每份需求開新對話時先讀。以 `main`（含 008）為準，取代 HANDOFF.md 的前端部分。API 欄位以 `stock-spec/api.md` 為準，這裡只講對應關係與陷阱。

## 技術與指令（在 `frontend/`）

React 19、TypeScript、Vite 8、Recharts、Vitest + Testing Library（jsdom）、oxlint。沒有路由、沒有狀態管理套件、沒有 CSS 框架。

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 開發，後端網址見 `.env`（本機 `http://localhost:8080`） |
| `npm run lint` | oxlint。既有的 `set-state-in-effect`、`purity` 警告是舊的，不是錯誤；不要新增錯誤 |
| `npm test` | Vitest，測試檔與元件同資料夾（`*.test.tsx`） |
| `npm run build` | `tsc -b` + vite build，base 是 `/stock-screener/`（GitHub Pages） |
| `npm run build:jar` | base `/`、輸出 `dist-jar`，API 用相對路徑（`.env.jar` 的 `VITE_API_BASE_URL` 是空字串），給 Back 包進 jar |

- CI（`pr-check.yml`）：`frontend/**` 有變更就跑 `npm ci`、lint、build、test，Node 22。四個都要過。
- 前端有改動時，`build` 與 `build:jar` 都要跑過；`tsc -b` 是型別檢查，也會檢查測試檔。
- 新環境缺套件就 `npm install`（依 lockfile）；不要改 `package.json`。
- 正式站是 jar 內的同網址版本；GitHub Pages 版用 `.env.production` 的後端網址。**不要寫死主機名稱，網址一律走 `api.ts` 的 `BASE_URL`。**
- 測試時不要把真實憑證、網址寫進測試或程式。
- QA 的 Playwright 在 `tests/e2e/`（Front 不改），靠 class 名稱找元素，見「已知陷阱」。

## 架構與資料流

單頁，進入點 `main.tsx` → `App.tsx`（唯一的頁面元件，約 390 行）。

- **全部 API 呼叫集中在 `src/api.ts`**，用 `getJson` / `fetchWithTimeout`（逾時 120 秒，後端休眠後第一次請求可能要 1 分鐘以上，載入狀態不能提早變成錯誤）。型別在 `src/types.ts`。
- **首頁每 30 秒自動更新** `refresh()`：報價、自選股、總經（台、美）。用 `Promise.allSettled`，任何一個失敗都**保留上次成功的資料**，只在該區塊標記失敗（`SectionStatus` + `FreshnessNote`）。
- 選到某檔股票（`selectedSymbol`）才抓該檔的日線、籌碼、基本面、評分、回測。
- 各區塊自己管資料的有：`ScreenerPanel`（每 10 分鐘讀今日訊號）、`ScreenerPredictions`、`ScreenerStrategy`（切到分頁才載入）、`SmartOrderPanel`（每 30 秒）。
- 頁首「更新」按鈕呼叫一串 `/run` 端點（`handleRunAll`），不是單純重新整理。
- 狀態都在元件內 `useState`；跨元件只靠 props 與兩個 context／hook：`useColorConvention`、`useToast`。

## 功能在哪裡

| 功能 | 檔案 | 主要 API |
| --- | --- | --- |
| 自選股清單、小走勢圖、新增／移除 | `WatchlistPanel`、`GlobalSearch`、`SymbolSearch`、`Sparkline` | `/api/symbols`、`/api/quotes`、`/api/price/{code}/history` |
| 個股標題（價格、漲跌、報價時間與狀態、本檔評分卡、白話結論） | `StockHeader`、`quoteFormat.ts`、`plainSummary.ts` | `/api/quotes` |
| 走勢（K 線、MA、RSI／MACD） | `TrendPanel` | `/api/price/{code}/history`、`/api/quotes/{symbol}/history`（備用折線） |
| 綜合評分（短／中／長，四個面向） | `ScorePanel` | `/api/scoring/{code}?market=` |
| 基本面／籌碼面（台、美不同欄位） | `FundamentalChipTabs`、`ValueBadge` | `/api/fundamental`、`/api/chip`、`/api/us-*` |
| 均線交叉試算（MA5/MA20，單一標的，預設收合） | `BacktestPanel` | `/api/backtest/{code}` |
| 總經（在「今天」首頁，看更多才展開） | `MacroSection`、`today/TodayMarket` | `/api/macro/*` |
| 條件通知（智慧單）、範本、白話條件、觸發歷史 | `SmartOrderPanel`、`ruleText.ts`、`RuleSymbolPicker` | `/api/smart-order/*` |
| 全市場訊號篩選（003）：今日訊號／預測紀錄 | `ScreenerPanel`、`ScreenerSignals`、`ScreenerPredictions`、`screenerFormat.ts` | `/api/screener/signals｜predictions｜performance` |
| 策略分頁（004）：版本、回測、調整比較、退回、自動更換 | `ScreenerStrategy`、`StrategyBlocks`、`AdminConfirmDialog`、`strategyFormat.ts`、`adminCredential.ts` | `/api/strategy*` |
| 我的策略（007-2）：編輯、一年試算、儲存在瀏覽器 | `src/myStrategy/`：`MyStrategyPanel`、`StrategyEditor`、`TrialResultView`、`TrialTrades`、`useTrial`、`useMyStrategies`、`storage.ts`、`format.ts` | `/api/my-strategy/options｜trials｜trials/{id}｜trials/{id}/trades` |
| 設定（漲跌色） | `SettingsPopover`、`colorConvention.ts` | 無（localStorage） |

`ScreenerPanel` 的 `TABS` 陣列放分頁，新增分頁加一筆即可。`dimensionLabels.ts` 是四個面向的中文名，評分與訊號清單共用。

## 共用規則

- **樣式**：全部在 `App.css`（區塊用前綴，如 `.screener-`、`.strategy-`、`.smart-order-`），變數在 `styles/tokens.css`（顏色、間距 `--space-*`、圓角）。深色主題。沿用 `.panel`、`.segment-tabs`、`.chip-row-item`、`.empty`、`.screener-hint` 等既有 class，不要另起一套。
- **漲跌色**：一律用 `useColorConvention()`（台灣紅漲綠跌、國際相反，使用者可切換）或 CSS 變數 `--up-color`／`--down-color`，不能寫死紅綠。**不能只靠顏色表達**：成功／失敗、符合／不符合、過期等都要有文字或符號（例如 `✓ 成功`）。
- **數字顯示**：`null` 顯示「—」，不要顯示 0；漲跌是 0 或 `null` 用中性色且不加「+」。百分比欄位後端已是 %（`1.25` = 1.25%）。時間一律顯示**台北時間**（美股也是），用 `Intl.DateTimeFormat` 指定 `Asia/Taipei`，不要用瀏覽器本地時區。
- **狀態顯示**：載入中用 `Skeleton`；失敗要「保留上次內容並標示更新失敗」，第一次就失敗才顯示錯誤文字與重新載入按鈕；後端回 200 但沒有資料（例如尚未篩選過）要有空狀態文字。
- **警語**：用 API 回的 `disclaimer`，不自己寫。
- **手機寬度**：375px 與桌面（1366）都要看，整頁不能有水平捲動。斷點是 767px（單欄）與 1099px（左右欄改上下）。欄位多的資料用卡片＋`dl` 的 `repeat(auto-fill, minmax())`，不要用寬表格。長文字加 `min-width: 0` 與 `overflow-wrap`。
- **命名**：元件 PascalCase 檔名，格式化／顯示規則放同資料夾外的 `*Format.ts`（`quoteFormat`、`screenerFormat`、`strategyFormat`），讓兩個元件用同一份解讀。UI 文字繁體中文。
- **機密**：前端沒有任何金鑰。管理憑證（策略退回、自動更換）只放 `adminCredential.ts` 的記憶體變數，不能進 `localStorage`、`sessionStorage`、網址、log、錯誤訊息、`VITE_` 環境變數。`ApiError` 的訊息只含路徑與狀態碼。
- **範圍**：只改 `frontend/`；API 不夠用時開 `contract-change` Issue，不自己改 `api.md`。

## 測試

- Vitest + Testing Library，`vite.config.ts` 設 jsdom、`globals`，`src/test/setup.ts` 載入 jest-dom。
- 慣例：`vi.mock('../api', …)` 換掉 API（要用 `ApiError` 就 `importOriginal` 再覆蓋函式）；用 `userEvent`；以 `getByRole`／`aria-label` 找元素。
- 重複出現的區塊（例如策略分頁的目前版本與調整比較都有「驗證期」）要用 `within(...)` 限定範圍。
- 要固定時間用 `vi.useFakeTimers({ toFake: ['Date'] })`，不要連 `setTimeout` 一起假造（會卡住 `userEvent`）。
- 新行為附測試；`null`、舊格式（後端還沒更新）、失敗、空資料都要有案例。

## 已知陷阱

1. **報價（010）**：自選股與個股標題都只用 API 的 `price`／`change`／`changePct`／`status`，經 `quoteView()` 解讀，兩處數字才會一樣；**不要再用日線自己算漲跌**。五種狀態 `OK`、`STALE`、`MISMATCH`、`CLOSED`、`NO_DATA`；超過 5 分鐘沒成功讀到 `/api/quotes`（`useQuoteDisconnected`）要把 `OK` 當 `STALE`。`status` 不存在（前後端分開部署的空窗）時照常顯示價格、漲跌顯示「—」，不能整頁出錯。自選股每列第三行是狀態小字，沒有內容也佔一行，列高才一致。
2. **前後端分開部署**：後端可能是舊格式。新欄位一律當選用處理，缺的時候退回舊行為（010 的 `status` 就是例子）。
3. **003 訊號清單**：某方向少於 5 檔照實顯示、0 檔顯示「今日沒有符合條件的標的」；`lastRun.status` 是 `FAILED`／`EXPIRED` 保留舊清單並標示；`WAITING_SOURCE`／`RUNNING` 標示更新中；資料日期早於今天超過 4 天標示可能過期（連假也會出現，正常）。`POST /api/screener/runs` 等觸發端點**前端不呼叫、不放憑證**。
4. **003 預測紀錄**：成功率（分鐘線、含停損）和 `dailyHitRate`／`controlHitRate`（日線）算法不同，**成功率旁不放對照組**；對照組比例標為「碰到目標的比例（日線）：選出的股票／全市場」並附樣本數。平均漲跌幅依預測方向，偏空時下跌為正。
5. **004 策略分頁**：「歷史回測」（日線、全市場、有對照組，可直接比）和「實際結果」（分鐘線）分兩區、不放同一列。`notes` 逐句原文顯示。回測平均報酬是負數照實顯示。退回與開關要先確認、輸入管理憑證，送出期間停用按鈕，401 顯示「管理憑證不正確」並清掉輸入，成功後以回應更新畫面（不先假設成功）。
6. **名稱容易混**：個股的「回測（MA5/MA20 交叉策略）」（`BacktestPanel`）和策略分頁的「歷史回測」是兩件事；「綜合評分」和清單的「短期分數」同一套規則，但非 v1 策略版本的清單分數可能和個股評分不同（清單會提示）。
7. **QA 靠 class 找元素**：`.watchlist-row`、`.standard-score-panel`、`.global-search-popover`、`.stock-header-code`、`.error-banner`、`.freshness-note`、`.smart-order-rule-item` 等不要改名或挪作他用，新區塊不要重用。改版面要先通知 QA。
8. **日期**：後端的日期都是台北時間或該市場當地日期，不要用瀏覽器的今天去比；台北的今天用 `screenerFormat.ts` 的 `taipeiToday()`。
9. **自動更新與狀態**：新增標的後只重讀 `/api/quotes`；後端對新標的的補抓有延遲，不在前端補救。
10. **bundle 偏大**（>500 kB 警告）是已知，沒有 code splitting。
11. **Windows 開發**：本機沒有 `pwsh`；Git Bash 會把 `--base /` 轉成路徑，需要時加 `MSYS_NO_PATHCONV=1`。
12. **開市判斷**（`marketStatus.ts`）只看星期與時間，沒有國定假日行事曆。
13. **我的策略（007-2）**：
    - 條件範圍、單位、預設值全用 `GET /api/my-strategy/options`，不寫死；`validateDraft`（`format.ts`）依 `ranges` 檢查，路徑和後端 400 的 `field` 同寫法（`canonicalField` 對應）。
    - 只有按「試算」才送；`useTrial` 每 2 秒查一次，卸載或送新的就停止；409／INTERRUPTED 只顯示重試鈕不自動重送；429 依 `Retry-After` 停用按鈕；輪詢 404 自動重送一次。
    - 瀏覽器儲存 key `stockwash.myStrategies`（`schemaVersion` 1，格式見 front.md）。讀到損壞或比程式新的版本，**不覆蓋**，先存到 `.backup` 再告知；寫入失敗要顯示錯誤、不能顯示成功；`storage` 事件同步多分頁。007-3 的總覽直接用 `useMyStrategies`／`storage.ts`，不要另寫。
    - `picksPerDirection`、`skipLimitLocked` 不上畫面，但儲存與送出都要保留原值；沒有條件時 `conditionsFail` 強制 false、非 FIXED 時 `amountPerStock` 為 null（`normalizeStrategy`）。
    - 技術面比重畫面是百分比（技術面 50、籌碼面 30），內部存 0.5。賺賠同字級（`.ms-big`），虧損不縮小；策略實線、大盤虛線並附圖例文字。
    - class 前綴 `.ms-`。測試假資料在 `myStrategy/fixtures.ts`，只給測試用。
14. **總覽（007-3，`src/overview/`）**：
    - 「總覽」是預設主分頁。沒存過策略時用 `GET /templates`：有範本顯示金額與範本切換（預先算好的結果，不查逐筆明細）；`templates` 是空陣列時只顯示大盤的一年金額與走勢＋「建立自己的策略」，不用系統 v1 代替。
    - 存過策略時 `homeStrategyId`、`homeView` 存在 `stockwash.myStrategies`，由 `useMyStrategies().setHome` 寫入。總覽和「我的策略」各有一份 hook，同分頁用 `STORE_CHANGED_EVENT` 同步（`storage` 事件只傳給別的分頁）。
    - 三個區塊依序載入：主角先，另外兩個等前面的完成（`onSettled`）。策略排行一次只送一個試算，不在畫面上（`useOnScreen`）不送。
    - 前往「我的策略」用 `IncomingEdit`（`draft` 範本或 `open` 已存策略），由 `App` 暫存、`MyStrategyPanel` 套用後清掉。
    - 既有 E2E 假設第一頁是個股，007-3 改預設頁後要 QA 配合。
15. **好用度（008）**：
    - 「總覽」上半部是「今天」首頁（`src/today/`：`TodayWatchlist`、`TodayPicks`、`TodayAlerts`、`TodayMarket`，class 前綴 `.today-`），各區自己載入、失敗只影響該區；`OverviewPanel` 的 `today` prop 由 `App` 傳入，沒傳就不顯示。
    - **白話結論 `plainSummary()`、白話條件 `ruleText.ts`（`describeRule`、`RULE_TEMPLATES`、`triggerView`）是純函式，有單元驗收測試，改文字規則要同步改測試**。
    - 術語說明在 `Glossary.tsx`（`Term`、`GlossaryText`），文字由 spec 定，不自己改；手機點一下展開。
    - 每日選股卡片：`.screener-open` 整列點開個股（不加自選）；`.screener-pick-action` 才是「＋ 加自選」。不在自選的個股用 `ViewExtra`（市場、中文名）開頁，頁首有「＋ 加自選」。
    - 條件通知的個股用 `RuleSymbolPicker` 搜尋全部台美股，不限自選股；通知紀錄優先用 `ruleName`／`ruleScope`／`ruleMarket`／`ruleCode`（api.md v6 快照），沒有就用目前規則，規則被刪顯示「已刪除的規則」。
    - 手機（<768px）自選股預設收合、點股票捲到 `#stock-content`；頁首「設定」「重新抓取資料」只剩圖示。
    - 首頁大盤摘要沒有加權指數（API 沒有每日大盤）。

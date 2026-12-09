# HANDOFF.md

交接文件，給完全沒接觸過這個專案的工程師／Agent 看。以下只寫在這個 repo 目前狀態下已經確認的事實；標註「未確認」的部分代表我沒有獨立驗證過，建議接手者自己查證一次再依賴。

## 1. 專案目的與目前完成的功能

這是一個**個人使用的原型系統**（非對外服務、不涉及投顧法規、不代客下單），目的是即時抓取台股與美股報價，做多來源洗價（正規化、交叉比對、異常值過濾），再疊加技術指標／籌碼／基本面／總體經濟四個維度算出短中長期的買賣建議分數，並提供回測與「智慧單」條件式通知功能。

目前已完成並上線的功能（依 commit 歷史與程式碼現狀確認）：

- **即時報價洗價**：多來源（Alpaca、Fugle WebSocket、TWSE MIS、Yahoo Finance）抓報價，交叉比對後產出信心分數與最大偏差百分比
- **訊號引擎**：技術指標策略、跨來源異常偵測策略、量化評分策略三層疊加產出 BUY/SELL/HOLD 建議
- **標準化評分引擎**（`ScoringService`）：整合 技術面／籌碼面／基本面／總經面 四個維度，分短/中/長三個 horizon 給分數與建議
- **台股五大面向**：即時報價、籌碼（三大法人買賣超、融資融券）、基本面（本益比/殖利率/營收）、總經（景氣對策信號等）、技術線圖＋回測（MA5/MA20 交叉策略）
- **美股五大面向對應**：總經用 OECD SDMX API + US Treasury 殖利率曲線（原本想用 FRED 但會被擋，已棄用）；基本面用 SEC EDGAR XBRL；籌碼面用 SEC Form 4 內部人申報（美股沒有三大法人制度，用這個當替代指標）；技術線圖/回測與台股共用同一套 `PriceHistory` 引擎
- **前端儀表板**：自選股管理、全域搜尋加入標的、走勢圖、評分卡、基本面/籌碼面分頁、回測結果、總經區塊、漲跌色慣例切換（台灣紅漲 vs 國際綠漲）
- **智慧單（2026-12-09 新增，最新功能）**：使用者可自訂約 40 種原始指標的門檻條件（涵蓋個股籌碼/基本面/技術與大盤 TAIEX 指數/總經），分「隔日」（用盤後資料決定當天是否武裝觸發）與「即時」（盤中用洗價結果持續檢查）兩階段評估，命中後透過 Telegram Bot 推播通知，每條規則可設定每日最多通知次數
- **排程**：後端有 `@Scheduled` 背景排程，每日自動重跑既有的資料抓取（原本全部要手動呼叫 `/api/xxx/run`），以及智慧單的 EOD/盤中評估 job

**目前狀態**：功能面已經相對完整，處於持續迭代優化階段。目前資料庫裡有一條我在驗證智慧單功能時建立的測試規則 `test-2330-margin-balance`（id=1，條件是台積電融資餘額 ≥ 0，一定會成立，純粹用來驗證 Telegram 推播有沒有真的送達），**這條是測試用的，接手者可以直接刪除**，不是正式規則。

## 2. 資料夾結構

```
/
├── .github/workflows/deploy-frontend.yml   # 唯一的 CI：frontend 變更時 build 並部署到 GitHub Pages
├── backend/                                 # Spring Boot 後端
│   ├── src/main/java/tw/justin/stockwash/
│   │   ├── api/            # 報價/追蹤清單/建議/抓取觸發等對外 REST controller
│   │   ├── backtest/       # 回測功能（MA5/MA20 交叉策略）
│   │   ├── chip/           # 台股籌碼面（三大法人、融資融券）+ 大盤籌碼彙總
│   │   ├── config/         # 外部服務設定類（Alpaca/Fugle/TWSE MIS/CORS）+ 共用 HTTP timeout 設定
│   │   ├── fundamental/    # 台股基本面（本益比/殖利率/營收）
│   │   ├── ingestion/      # 即時報價多來源抓取與洗價前的原始資料
│   │   ├── macro/          # 台股與美股總經指標
│   │   ├── marketindex/    # 大盤指數（目前只有 TAIEX）追蹤
│   │   ├── persistence/    # 所有 JPA Entity 與 Repository（整個專案的資料模型都在這裡，不分散在各功能包）
│   │   ├── price/          # 台美股歷史價格、技術指標計算（MA/RSI/MACD/布林通道）
│   │   ├── schedule/       # 背景排程：每日自動抓取 + 交易時段判斷
│   │   ├── scoring/        # 標準化評分引擎（四維度 × 三 horizon）
│   │   ├── signal/         # 訊號引擎（技術/異常偵測/量化三策略疊加）
│   │   ├── smartorder/     # 智慧單：指標目錄、條件評估、排程評估 job、Telegram 推播、CRUD controller
│   │   ├── uschip/         # 美股籌碼面（SEC Form 4 內部人申報）
│   │   ├── usfundamental/  # 美股基本面（SEC EDGAR XBRL）
│   │   └── washing/        # 多來源報價洗價邏輯
│   ├── src/main/resources/
│   │   ├── application.yml       # 預設設定（本機用 H2），所有金鑰走環境變數
│   │   ├── application-prod.yml  # prod profile 覆蓋（Postgres 連線、CORS 允許來源）
│   │   └── db/migration/         # Flyway 版本化 migration，V1~V15（詳見第 3/5 節）
│   ├── src/test/         # 只有一個 Spring Boot context-loads 的 smoke test，沒有真正的單元/整合測試
│   ├── pom.xml
│   ├── mvnw / mvnw.cmd   # Maven wrapper
│   └── local-env.ps1     # 本機環境變數腳本（已 gitignore，內容未確認，應該是放本機測試用的金鑰）
└── frontend/              # React + Vite 前端
    ├── src/
    │   ├── App.tsx / App.css      # 主畫面與大部分樣式
    │   ├── api.ts                 # 所有打後端 API 的 fetch 函式集中在這一支
    │   ├── types.ts               # 所有後端 DTO 對應的 TypeScript 型別
    │   ├── marketStatus.ts        # 台美股開盤/收盤/週末狀態判斷（前端自己算，不靠後端）
    │   ├── colorConvention.ts     # 漲跌色慣例（台灣紅漲 / 國際綠漲）邏輯
    │   ├── components/            # 所有 UI 元件（每個功能區塊一個檔案，如 SmartOrderPanel.tsx、WatchlistPanel.tsx）
    │   ├── hooks/                 # 自訂 hook（toast、色彩慣例、彈出層外點關閉）
    │   ├── data/                  # 手動維護的台美股代碼/中文名對照靜態 JSON（不是正式資料源）
    │   └── styles/tokens.css      # CSS 變數（顏色、間距、圓角）設計 token
    ├── .env               # 本機開發用的 VITE_API_BASE_URL（指向 localhost:8080，無機密內容）
    ├── .env.production    # production build 用的 VITE_API_BASE_URL（指向正式後端網址，無機密內容）
    ├── vite.config.ts
    └── package.json
```

## 3. 技術棧與版本

**後端**（確認自 `backend/pom.xml`）：
- Java 17（`<java.version>17</java.version>`）
- Spring Boot 4.2.0（`spring-boot-starter-parent`），用的是 Spring Boot 4.x 系列的模組化 starter（`spring-boot-starter-webmvc`、`spring-boot-starter-data-jpa` 等）
- Flyway（`flyway-database-postgresql`，含 PostgreSQL 支援）
- Jackson（`jackson-databind`，JSON 序列化）
- Lombok（optional）
- H2（runtime，本機用）、PostgreSQL driver（runtime，正式環境用）
- 建置工具：Maven（用 `mvnw`/`mvnw.cmd` wrapper，不依賴本機裝 Maven）

**前端**（確認自 `frontend/package.json`）：
- React 19.3.1 + react-dom 19.3.1
- TypeScript ~7.0.2
- Vite 8.4.0 + `@vitejs/plugin-react` 6.3.0
- Recharts 3.11.3（圖表）
- oxlint 1.94.0（linter，取代 ESLint）
- Node.js 版本：CI 用 Node 20（見 `.github/workflows/deploy-frontend.yml`），本機未強制規定版本

**資料庫**：
- 本機開發：H2 檔案型資料庫（`backend/data/stockwash`，已 gitignore）
- 正式環境：PostgreSQL（Supabase 代管，連線字串由 Render 環境變數注入）
- Schema 一律由 Flyway migration 管理，JPA 設成 `ddl-auto: validate`（Hibernate 只驗證不會自動改 schema）

## 4. 怎麼在本機啟動、怎麼跑測試

**後端**（重要：本機系統預設的 `java` 版本未確認是否為 17，之前有紀錄顯示系統預設是 JDK 11，需要另外指定 JDK 17 的 `JAVA_HOME`）：

```powershell
cd backend
$env:JAVA_HOME = "C:/Program Files/Eclipse Adoptium/jdk-17.0.21.10002-hotspot"
$env:PATH = "$env:JAVA_HOME/bin;$env:PATH"
./mvnw.cmd spring-boot:run
```

上面的 JDK 路徑是「未確認」項目——這是我這台機器當時裝的路徑，接手者的機器上路徑可能不同，用 `java -version` 確認是 17 即可，不一定要照抄這個路徑。

啟動後預設監聽 `http://localhost:8080`，會自動跑 Flyway migration、用 H2 建立/更新本機資料庫。本機預設不會有任何外部金鑰（Alpaca/Fugle/Telegram），這些服務會在沒有金鑰時記錄警告並跳過，不會讓應用程式啟動失敗。

編譯檢查（不啟動）：
```powershell
./mvnw.cmd -DskipTests compile
```

跑測試：
```powershell
./mvnw.cmd test
```
**注意**：目前只有一個 `StockwashBackendApplicationTests.contextLoads()` smoke test，沒有任何功能性的單元測試或整合測試覆蓋。

**前端**：

```powershell
cd frontend
npm install
npm run dev        # 本機開發伺服器，預設 http://localhost:5173，API 打 .env 裡設的 localhost:8080
npm run build       # tsc 型別檢查 + vite build，產出到 dist/
npm run lint        # oxlint
```

前端沒有任何測試腳本或測試檔案（`package.json` 裡沒有 `test` script，全專案也搜不到任何 `*.test.*` 檔案）。`npm run build` 裡的 `tsc -b` 是唯一的自動化型別正確性檢查。

## 5. 目前的 git 狀態

- **是 git repo**：是（`git rev-parse --is-inside-work-tree` 回傳 true）
- **remote**：只有一個，`origin` → `https://github.com/justinn779/stock.git`（public repo，為了 GitHub Pages 免費方案需求設為 public；已確認過沒有金鑰/憑證進入過 git 歷史）
- **分支**：只有 `main`（本地與遠端都只有這一條），目前在 `main` 上
- **工作目錄狀態**：乾淨（無未提交變更），本次任務開始前已確認過
- **最新幾筆 commit**（由新到舊）：
  1. `978a0fa` 修正市場狀態文字：美股非交易時段改顯示「收盤」而非「休市」
  2. `d6756b5` 新增智慧單功能：自訂條件觸發的 Telegram 盤中/隔日通知
  3. `17c45d4` 重構台美股儀表板 UI/UX
  4. 再往前是逐步加上美股總經/籌碼/基本面、回測、評分引擎等功能的 commit
- 總 commit 數：22
- 沒有開 PR 流程（commit 都直接推 `main`），沒有 branch protection（未確認，但從單分支直推模式推測沒有）
- CI 只有 `.github/workflows/deploy-frontend.yml` 一個 workflow，只在 `frontend/**` 變更時觸發，build 完直接部署到 GitHub Pages；**後端沒有 GitHub Actions**，Render 是透過它自己的 GitHub 整合直接監看 `main` 分支自動重新部署（未在 repo 內看到設定檔，這部分設定在 Render 後台，不在程式碼裡）

## 6. 重要設計決定與原因

- **所有外部 HTTP 呼叫統一用 `ExternalHttpClients.timeoutBuilder()`**（8 秒連線／15 秒讀取）：之前有個已修復的事故是某個外部來源沒設逾時，導致整個後端卡住無回應，之後所有新的外部呼叫都照這個模式寫
- **TWSE 相關端點要先打一次 `https://www.twse.com.tw/zh/` 做 cookie warmup** 才能正常拿到資料（`rwd` 開頭的端點），否則 TWSE 會回傳「無資料」而不是錯誤，容易誤判成真的沒資料
- **美股總經指標改用 OECD SDMX API + US Treasury 官方殖利率曲線**，取代原本想用的 FRED fredgraph.csv（本機與 Render 都會被擋，且使用者不想申請 FRED API key）
- **美股籌碼面用 SEC Form 4 內部人申報取代三大法人**：美股沒有台股那種三大法人買賣超制度，用內部人申報（買賣超、90 天窗口）當替代指標，是刻意的簡化
- **Schema 一律用 Flyway 版本化 migration，JPA 只驗證不自動建表**：確保本機 H2 與正式 Postgres 的 schema 永遠一致，不會因為 Hibernate 自動建表造成兩邊不同步
- **智慧單條件存成 JSON 字串（TEXT 欄位），不正規化成多張表**：條件結構在原型階段還會持續演進，JSON 改起來成本比改 schema 低，符合這個專案「原型優先、快速迭代」的整體風格
- **智慧單用兩階段評估（隔日 EOD 先篩、盤中才細查）**：使用者明確要求用這個方式省資源——隔日條件（籌碼/總經/基本面這類只有盤後才有的資料）先決定一條規則今天要不要「武裝」，盤中只對已武裝的規則持續檢查即時條件（價格/指數類），不會每 30 秒對所有規則全部重算
- **Telegram 推播用輪詢 `getUpdates`（每分鐘），不用 webhook**：Render 免費方案有冷啟動問題，服務睡眠時 webhook 可能漏接，輪詢雖然有最多一分鐘延遲但比較不會漏掉使用者傳的 `/start`
- **後端所有金鑰/連線字串都走環境變數，程式碼裡不寫死任何機密值**：方便同一份程式碼在本機（H2 + 無金鑰也能跑）與正式環境（Postgres + 真實金鑰）之間切換
- **這整個專案刻意走「輕量原型」路線，不是正式產品等級的穩定度**：單人使用、可接受原型等級的風險與取捨（例如美股中文名清單是手動維護的靜態 JSON，不是正式資料源；市場開盤時間判斷沒有接假日行事曆，只看星期與時間）

## 7. 已知問題、做到一半的東西、TODO

- **Render 免費方案休眠會讓 `@Scheduled` 排程整個不執行**：這是今天（2026-12-09）在驗證智慧單功能時實際發現的問題——Render 免費方案閒置約 15 分鐘會把服務整個停掉（不只是變慢），停掉期間 JVM 行程不存在，排程自然不會跑；要等有新的 HTTP 請求把服務叫醒才會恢復。這代表「每日自動抓取」「智慧單 EOD/盤中評估」這些排程的可靠度，實際上取決於有沒有流量讓服務保持清醒，目前**沒有**任何保活機制（沒有外部 keep-alive ping、沒有升級付費方案）。這是目前最大的已知風險，尚未處理
- **智慧單盤中技術指標是簡化版**：`ConditionEvaluator.latestTechnical()` 裡的 RSI14/MACD/均線相關指標，目前是用「昨收為準」算出來的序列值，沒有把當天即時價格塞進序列重新計算，程式碼裡有註解標註這是刻意的 v1 簡化，不是 bug
- **市場開盤時間判斷沒有假日行事曆**：前端 `marketStatus.ts` 與後端 `MarketHoursService` 都只看星期幾＋時間，國定假日當天還是會顯示「盤中」，這是已知且接受的簡化
- **測試用的智慧單規則還留在正式環境資料庫**：`test-2330-margin-balance`（id=1），是驗證 Telegram 推播時建立的，條件設計成一定會成立，純粹測試用途，應該刪除或留著當範例都可以，接手者自行判斷
- **前端完全沒有測試**，後端只有一個 context-loads smoke test，沒有任何功能性測試覆蓋——要改動既有邏輯時只能靠手動驗證（本機瀏覽器操作 + curl API）
- **前端 build 產出的 JS bundle 偏大**（834KB，vite build 有警告），目前沒有做 code splitting，是已知但還沒處理的效能債
- **智慧單指標目錄目前約 40 種，是 v1 版本**：使用者原始需求提到「參考聰明投平台」的指標廣度，目前涵蓋個股籌碼/基本面/技術 + 大盤 TAIEX/總經，但沒有涵蓋聰明投平台的全部指標種類（這是刻意分階段做的，不是漏掉）

## 8. 寫死在程式裡的設定、金鑰位置

**不含任何金鑰內容，只列位置：**

- `backend/src/main/resources/application.yml`：所有外部服務金鑰都寫成 `${ENV_VAR_NAME:預設值}` 的形式讀環境變數，本機預設值都是空字串（代表本機不需要金鑰也能跑，對應服務會跳過）。涉及的環境變數名稱：
  - `ALPACA_API_KEY_ID` / `ALPACA_API_SECRET_KEY`（Alpaca 報價 API）
  - `FUGLE_API_KEY`（Fugle WebSocket 報價）
  - `TELEGRAM_BOT_TOKEN`（智慧單 Telegram 推播，已於 2026-12-09 在 Render 正式環境設定完成並驗證綁定成功）
  - `STOCKWASH_SCHEDULER_ENABLED`（排程開關，預設 `true`）
  - `PORT`（服務監聽埠，預設 8080，Render 會自動注入）
- `backend/src/main/resources/application-prod.yml`：正式環境 profile，額外需要的環境變數：
  - `SPRING_DATASOURCE_URL` / `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD`（Supabase Postgres 連線）
  - `STOCKWASH_CORS_ALLOWED_ORIGINS`（允許跨來源的前端網址）
- 上述正式環境變數的實際值設定在 **Render 後台**（dashboard.render.com），不在程式碼或 repo 任何檔案裡
- `backend/local-env.ps1`：本機用的環境變數腳本，已 gitignore，內容未確認（沒有讀取，依慣例推測是放本機測試用的金鑰，接手者自己确認）
- `frontend/.env` / `frontend/.env.production`：只有 `VITE_API_BASE_URL`（後端網址），不是機密資訊，已進 git 版控
- 前端完全沒有任何 API 金鑰或機密——所有需要金鑰的呼叫都在後端代理

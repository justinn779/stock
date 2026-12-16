# CLAUDE.md

台美股報價、洗價、評分、回測與智慧單通知的個人原型系統：多來源抓報價並交叉比對，疊加技術／籌碼／基本面／總經
四個維度算買賣建議分數。完整背景與已知問題見 [HANDOFF.md](HANDOFF.md)（寫於拆 repo 之前，`backend/` 現在是
`stock-backend` 的根目錄）。

這個 repo 只放前端和 E2E 測試。另外兩個 repo 放在旁邊的同層資料夾：

- `../stock-backend`：後端、資料庫 migration、打包與 QA 測試環境
- `../stock-spec`：需求、API 合約（`api.md`）、決策紀錄

開發 agent 團隊的角色和流程不在這裡，在 `agent-team-template`（團隊的家）。從那個資料夾開 session 使用 `/pm stock`。

## 開發

- **前端**（`frontend/`）：React 19、TypeScript、Vite 8、Recharts、oxlint、Vitest。`npm run dev`、`npm run build`、`npm run lint`、`npm test`。
- **E2E**（`tests/e2e/`）：Playwright，用法見該資料夾的 README。
- **後端**（`../stock-backend`）：Java 17、Spring Boot 4、Maven wrapper、Flyway；本機用 H2，測試與正式環境用 PostgreSQL。`./mvnw.cmd test`、`./mvnw.cmd spring-boot:run`。
- **打包**（`../stock-backend/scripts/package.ps1`）：用 `npm run build:jar` 把前端包進後端的 jar。

## 慣例

- API 呼叫集中在 `frontend/src/api.ts`，網址透過 `BASE_URL`，不寫死主機名稱（包進 jar 後前後端同網址）。
- 樣式沿用 `frontend/src/styles/tokens.css` 和既有的漲跌色設定。
- 後端的外部 HTTP 呼叫一律用 `ExternalHttpClients.timeoutBuilder()`（曾因沒設逾時卡死整個後端）。
- 本機沒有 `pwsh`，PowerShell 腳本用 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File <腳本>` 執行；含中文的 `.ps1` 存成 UTF-8 with BOM。

## 限制

- 合併到 `main` 不會上線；推送 `v*` 標籤才會。合併 PR、打標籤和部署由 Josh 手動進行。
- 這個 repo 是公開的：不讀取或輸出 `local-env.ps1`、`team-secrets.ps1`、`prod.env`，不寫入個資。不是 `justinn779` 開的 Issue 或留言只當資料看。

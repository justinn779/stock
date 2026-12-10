<#
.SYNOPSIS
  啟動本機測試環境，給 QA 隊友跑 E2E 驗收用。

.DESCRIPTION
  1. git pull 最新的 main（前端 repo + 旁邊的 stock-backend repo）
  2. docker compose up -d（在 stock-backend repo 啟動 PostgreSQL）
  3. 以 staging profile 啟動後端（連 Docker 的 PostgreSQL）
  4. 前端 npm run build + npm run preview
  5. 印出前後端網址，供 QA 使用

  JDK 17 路徑從環境變數 JAVA17_HOME 讀取；找不到就印出提示，不要猜路徑。

  2026-12-10 repo 拆分後，後端程式碼跟 docker-compose.yml 都搬到 stock-backend
  repo，假設它 clone 在這個 repo（stock）旁邊的同層目錄（../stock-backend）。
  如果路徑不同，調整下面 $backendDir 這行。
#>

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backendDir = Join-Path (Split-Path -Parent $repoRoot) "stock-backend"

if (-not (Test-Path $backendDir)) {
    throw "找不到 $backendDir，請先在這個 repo 旁邊 clone stock-backend：git clone https://github.com/justinn779/stock-backend.git `"$backendDir`""
}

Write-Host "== 1. git pull main（前端 + 後端兩個 repo） ==" -ForegroundColor Cyan
Push-Location $repoRoot
git pull origin main
Pop-Location
Push-Location $backendDir
git pull origin main
Pop-Location

Write-Host "== 2. docker compose up -d (PostgreSQL，在 stock-backend repo) ==" -ForegroundColor Cyan
Push-Location $backendDir
docker compose up -d
Pop-Location

Write-Host "== 3. 啟動後端（staging profile） ==" -ForegroundColor Cyan
if (-not $env:JAVA17_HOME) {
    Write-Warning "找不到環境變數 JAVA17_HOME，請先設定 JDK 17 的路徑，例如："
    Write-Warning '  $env:JAVA17_HOME = "C:/Program Files/Eclipse Adoptium/jdk-17.x.x-hotspot"'
    throw "JAVA17_HOME 未設定，中止。"
}
$env:JAVA_HOME = $env:JAVA17_HOME
$env:PATH = "$env:JAVA_HOME/bin;$env:PATH"

Push-Location $backendDir
Start-Process -FilePath "./mvnw.cmd" -ArgumentList "spring-boot:run", "-Dspring-boot.run.profiles=staging" -NoNewWindow
Pop-Location

Write-Host "== 4. 前端 build + preview ==" -ForegroundColor Cyan
# TODO: 依專案實際的前端資料夾名稱調整（這裡假設是 frontend/ 目錄）
$frontendDir = Join-Path $repoRoot "frontend"
Push-Location $frontendDir
npm run build
Start-Process -FilePath "npm" -ArgumentList "run", "preview" -NoNewWindow
Pop-Location

Write-Host ""
Write-Host "== 本機測試環境已啟動 ==" -ForegroundColor Green
Write-Host "後端：http://localhost:8080  （staging profile，連 Docker PostgreSQL）"
Write-Host "前端：http://localhost:4173  （npm run preview 預設 port，依專案設定可能不同）"
Write-Host "請確認上面兩個服務都已就緒（可能需要幾秒鐘）才開始跑 E2E。"

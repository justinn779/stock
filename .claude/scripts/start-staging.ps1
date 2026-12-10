<#
.SYNOPSIS
  啟動本機測試環境，給 QA 隊友跑 E2E 驗收用。

.DESCRIPTION
  1. git pull 最新的 main
  2. docker compose up -d（啟動 PostgreSQL）
  3. 以 staging profile 啟動後端（連 Docker 的 PostgreSQL）
  4. 前端 npm run build + npm run preview
  5. 印出前後端網址，供 QA 使用

  JDK 17 路徑從環境變數 JAVA17_HOME 讀取；找不到就印出提示，不要猜路徑。
  後端/前端的 port、相對路徑依專案實際結構可能需要調整（標了 TODO 的地方）。
#>

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

Write-Host "== 1. git pull main ==" -ForegroundColor Cyan
Push-Location $repoRoot
git pull origin main
Pop-Location

Write-Host "== 2. docker compose up -d (PostgreSQL) ==" -ForegroundColor Cyan
Push-Location $repoRoot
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

# TODO: 依專案實際的後端資料夾名稱與啟動指令調整（這裡假設是 Maven + backend/ 目錄）
$backendDir = Join-Path $repoRoot "backend"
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

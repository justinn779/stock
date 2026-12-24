<#
.SYNOPSIS
  啟動開發團隊：檢查環境，然後以 PM 身分開啟 Claude Code CLI。
.EXAMPLE
  .claude/scripts/team.ps1
  .claude/scripts/team.ps1 -CheckOnly
#>
param([switch]$CheckOnly)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$parent = Split-Path -Parent $root
$backend = Join-Path $parent "stock-backend"
$spec = Join-Path $parent "stock-spec"
$missing = 0

function Test-Item([string]$name, [bool]$ok, [string]$fix, [bool]$required = $true) {
    if ($ok) { Write-Host "[OK]   $name" -ForegroundColor Green; return }
    if ($required) { $script:missing++; Write-Host "[缺少] $name → $fix" -ForegroundColor Red }
    else { Write-Host "[提醒] $name → $fix" -ForegroundColor Yellow }
}
# 官方安裝程式放在這裡，但不一定會加進 PATH
$claudeBin = Join-Path $env:USERPROFILE ".local\bin"
if (Test-Path (Join-Path $claudeBin "claude.exe")) { $env:PATH = "$claudeBin;$env:PATH" }

function Test-Command([string]$name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }

Test-Item "Claude Code CLI" (Test-Command "claude") "Agent Teams 只有 CLI 支援，安裝：irm https://claude.ai/install.ps1 | iex"
Test-Item "stock-backend" (Test-Path (Join-Path $backend "pom.xml")) "git clone https://github.com/justinn779/stock-screener-backend.git `"$backend`""
Test-Item "stock-spec" (Test-Path (Join-Path $spec "templates")) "git clone https://github.com/justinn779/stock-screener-spec.git `"$spec`""
Test-Item "GitHub CLI" (Test-Command "gh") "安裝 GitHub CLI 並執行 gh auth login"
Test-Item "Node.js" (Test-Command "node") "安裝 Node.js 22"

$dockerOk = $false
if (Test-Command "docker") {
    $ErrorActionPreference = "Continue"
    docker info *> $null
    $dockerOk = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = "Stop"
}
Test-Item "Docker" $dockerOk "啟動 Docker Desktop（QA 階段需要）" $false
Test-Item "Telegram 通知" (Test-Path (Join-Path $PSScriptRoot "team-secrets.ps1")) "複製 team-secrets.example.ps1 成 team-secrets.ps1 並填入；沒有也能跑，只是不會推播" $false

if ($missing -gt 0) { Write-Host "`n請先補上缺少的項目。" -ForegroundColor Red; exit 1 }
if ($CheckOnly) { exit 0 }

Push-Location $root
try { claude --agent pm --add-dir $backend $spec }
finally { Pop-Location }

<#
.SYNOPSIS
  所有 agent 共用的 Telegram 推播腳本。

.DESCRIPTION
  從 .claude/scripts/team-secrets.ps1（gitignore，不進版控）讀取
  TEAM_TG_BOT_TOKEN / TEAM_TG_CHAT_ID，呼叫 Telegram Bot API 的
  sendMessage 推播一則訊息。這是「團隊專用 Bot」，不要沿用專案本身
  既有的 Bot token。

.PARAMETER Message
  要推播的訊息內容。

.EXAMPLE
  .claude/scripts/tg-notify.ps1 -Message "Issue #42 需要 Josh 核准"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Message
)

$secretsPath = Join-Path $PSScriptRoot "team-secrets.ps1"
if (Test-Path $secretsPath) {
    . $secretsPath
}

$botToken = $env:TEAM_TG_BOT_TOKEN
$chatId = $env:TEAM_TG_CHAT_ID

if (-not $botToken -or -not $chatId) {
    Write-Warning "TEAM_TG_BOT_TOKEN / TEAM_TG_CHAT_ID 未設定，略過 Telegram 推播：$Message"
    exit 0
}

$uri = "https://api.telegram.org/bot$botToken/sendMessage"
try {
    Invoke-RestMethod -Uri $uri -Method Post -Body @{
        chat_id = $chatId
        text    = $Message
    } -ErrorAction Stop | Out-Null
}
catch {
    Write-Warning "Telegram 推播失敗：$($_.Exception.Message)"
}

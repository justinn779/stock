<#
  範本檔案。複製成 .claude/scripts/team-secrets.ps1（記得加進 .gitignore，
  不要把真實 token 提交進版控），填入團隊專用 Telegram Bot 的憑證。

  不要沿用專案本身既有的 TELEGRAM_BOT_TOKEN，另外建立一個團隊專用的 Bot。
#>

$env:TEAM_TG_BOT_TOKEN = "請填入團隊專用 Bot 的 token"
$env:TEAM_TG_CHAT_ID = "請填入要接收通知的 chat id"

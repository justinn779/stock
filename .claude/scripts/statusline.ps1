<#
.SYNOPSIS
  Claude Code 狀態列腳本。顯示目前用量，並在用量跨過門檻時推播 Telegram 通知。

.DESCRIPTION
  從 stdin 讀取 Claude Code 傳入的 JSON（結構依 Claude Code 版本可能調整，
  所有欄位讀取都要能處理「欄位不存在」的情況，不能讓狀態列整個壞掉）。

  - 每週用量（rate_limits.seven_day.used_percentage）：每跨過
    10%、20%、30%……90% 推一次 Telegram 通知。
  - 5 小時用量（rate_limits.five_hour.used_percentage）：達到 80% 推一次。
  - 已通知過的門檻記錄在 .claude/usage-state.json（gitignore），並用
    對應的 resets_at 區分週期，同一週期內同一門檻只推一次；偵測到
    resets_at 變了（代表進入新週期）就重置該週期已通知的門檻紀錄。

  任何讀取/解析失敗都要吞掉（try/catch），最差情況只是狀態列資訊比較
  少，不能讓整個 hook 掛掉。
#>

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$statePath = Join-Path $PSScriptRoot "..\usage-state.json"
$notifyScript = Join-Path $PSScriptRoot "tg-notify.ps1"
$weeklyThresholds = 10, 20, 30, 40, 50, 60, 70, 80, 90

function Read-State($path) {
    if (Test-Path $path) {
        try {
            return Get-Content $path -Raw | ConvertFrom-Json
        }
        catch { }
    }
    return [PSCustomObject]@{
        five_hour = [PSCustomObject]@{ resets_at = $null; notified80 = $false }
        seven_day = [PSCustomObject]@{ resets_at = $null; notified = @() }
    }
}

function Save-State($path, $state) {
    try {
        $state | ConvertTo-Json -Depth 5 | Set-Content -Path $path -Encoding utf8
    }
    catch { }
}

function Get-Field($obj, [string[]]$path) {
    $cur = $obj
    foreach ($seg in $path) {
        if ($null -eq $cur) { return $null }
        $cur = $cur.$seg
    }
    return $cur
}

$input_json = $null
try {
    $raw = [Console]::In.ReadToEnd()
    if ($raw) { $input_json = $raw | ConvertFrom-Json }
}
catch { }

$state = Read-State $statePath
$stateChanged = $false

$fiveHourPct = Get-Field $input_json @("rate_limits", "five_hour", "used_percentage")
$fiveHourResetsAt = Get-Field $input_json @("rate_limits", "five_hour", "resets_at")
$weekPct = Get-Field $input_json @("rate_limits", "seven_day", "used_percentage")
$weekResetsAt = Get-Field $input_json @("rate_limits", "seven_day", "resets_at")

# 5 小時用量：達到 80% 通知一次
if ($null -ne $fiveHourPct) {
    if ($state.five_hour.resets_at -ne $fiveHourResetsAt) {
        $state.five_hour.resets_at = $fiveHourResetsAt
        $state.five_hour.notified80 = $false
        $stateChanged = $true
    }
    if ($fiveHourPct -ge 80 -and -not $state.five_hour.notified80) {
        & $notifyScript -Message "[用量通知] 5 小時用量已達 $([math]::Round($fiveHourPct))%"
        $state.five_hour.notified80 = $true
        $stateChanged = $true
    }
}

# 每週用量：每跨過 10% 的倍數通知一次
if ($null -ne $weekPct) {
    if ($state.seven_day.resets_at -ne $weekResetsAt) {
        $state.seven_day.resets_at = $weekResetsAt
        $state.seven_day.notified = @()
        $stateChanged = $true
    }
    $notified = @($state.seven_day.notified)
    foreach ($threshold in $weeklyThresholds) {
        if ($weekPct -ge $threshold -and ($notified -notcontains $threshold)) {
            & $notifyScript -Message "[用量通知] 本週用量已達 $threshold%"
            $notified += $threshold
            $stateChanged = $true
        }
    }
    $state.seven_day.notified = $notified
}

if ($stateChanged) {
    Save-State $statePath $state
}

$parts = @()
if ($null -ne $fiveHourPct) { $parts += "5h: $([math]::Round($fiveHourPct))%" }
if ($null -ne $weekPct) { $parts += "7d: $([math]::Round($weekPct))%" }
$model = Get-Field $input_json @("model", "display_name")
if ($model) { $parts = @($model) + $parts }

if ($parts.Count -gt 0) {
    Write-Output ($parts -join " | ")
}
else {
    Write-Output "agent-team"
}

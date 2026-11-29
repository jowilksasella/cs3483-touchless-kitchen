# Claude 工作看門狗：每 5 分鐘由 Windows 工作排程器執行。
# 讀取 06_Prototype\.heartbeat（JSON: status/task/at），若 status=running 且超過 $StaleMinutes 分鐘無更新，
# 彈出 Windows 通知一次（同一個心跳只通知一次）。status=idle 時不通知。
param([int]$StaleMinutes = 15)
$ErrorActionPreference = 'Stop'
$root  = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$hb    = Join-Path $root '.heartbeat'
$mark  = Join-Path $root '.heartbeat.alerted'
$log   = Join-Path $root '.heartbeat.log'
function Log($m) { Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $m) -Encoding UTF8 }
function Toast($title, $body) {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
  $esc = { param($s) [Security.SecurityElement]::Escape($s) }
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml("<toast scenario='reminder'><visual><binding template='ToastGeneric'><text>$(& $esc $title)</text><text>$(& $esc $body)</text></binding></visual><actions><action content='知道了' arguments='dismiss' activationType='system'/></actions><audio src='ms-winsoundevent:Notification.Reminder'/></toast>")
  $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
}
try {
  if (-not (Test-Path $hb)) { exit 0 }
  $j = Get-Content -Raw -Encoding UTF8 $hb | ConvertFrom-Json
  if ($j.status -ne 'running') { exit 0 }
  $at  = [DateTime]::Parse($j.at, $null, [Globalization.DateTimeStyles]::AdjustToUniversal)
  $age = ([DateTime]::UtcNow - $at).TotalMinutes
  if ($age -lt $StaleMinutes) { exit 0 }
  if ((Test-Path $mark) -and ((Get-Content -Raw $mark).Trim() -eq $j.at)) { exit 0 }
  $local = $at.AddHours(8).ToString('HH:mm')
  Toast 'Claude 工作可能已中斷' ("最後心跳 {0} HKT（{1:N0} 分鐘前）`n任務：{2}`n請返回 Claude Code 發訊息讓我續做。" -f $local, $age, $j.task)
  Set-Content -Path $mark -Value $j.at -Encoding ASCII
  Log "ALERT age=$([int]$age)m task=$($j.task)"
} catch { Log "ERROR $($_.Exception.Message)" }

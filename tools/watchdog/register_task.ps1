# 註冊／更新 Windows 工作排程器任務 ClaudeWorkWatchdog（每 5 分鐘、只在用戶登入時、隱藏視窗）。
# 移除：Unregister-ScheduledTask -TaskName ClaudeWorkWatchdog -Confirm:$false
$vbs = Join-Path $PSScriptRoot 'run_hidden.vbs'
$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"{0}"' -f $vbs)
$t = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$p = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
Register-ScheduledTask -TaskName 'ClaudeWorkWatchdog' -Action $a -Trigger $t -Principal $p -Settings $s -Force | Out-Null
(Get-ScheduledTask ClaudeWorkWatchdog).Actions | Select-Object Execute, Arguments | Format-List

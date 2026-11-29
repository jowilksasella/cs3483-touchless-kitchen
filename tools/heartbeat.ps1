# Usage (on Windows): powershell -NoProfile -File tools\heartbeat.ps1 -Task "<doing now>" [-Status running|idle]
# Writes .heartbeat (gitignored) that tools\watchdog\watchdog.ps1 reads every 5 minutes.
param([string]$Task = '', [ValidateSet('running', 'idle')][string]$Status = 'running')
$root = Split-Path $PSScriptRoot -Parent
$hb = Join-Path $root '.heartbeat'
if (-not $Task -and (Test-Path $hb)) { try { $Task = (Get-Content -Raw -Encoding UTF8 $hb | ConvertFrom-Json).task } catch {} }
$obj = [ordered]@{ status = $Status; task = $Task; at = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ') }
[IO.File]::WriteAllText($hb, ($obj | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))

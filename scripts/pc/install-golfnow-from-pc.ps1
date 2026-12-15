# One-time setup: adds the hourly "GolfWithJim - GolfNow from PC" task, then runs it once now.
$log = Join-Path $PSScriptRoot "install-golfnow-from-pc-log.txt"
$script = Join-Path $PSScriptRoot "golfnow-from-pc.ps1"
$out = @("Run at $(Get-Date)")
try {
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(6).AddMinutes(25) -RepetitionInterval (New-TimeSpan -Hours 1)
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName "GolfWithJim - GolfNow from PC" -Action $action -Trigger $trigger -Settings $settings -Description "Collects GolfNow tee times hourly (6 AM - 9 PM) and publishes them to the Golf With Jim site." -Force | Out-Null
  $out += "Task added: GolfWithJim - GolfNow from PC (hourly, 6 AM - 9 PM)"
  Start-ScheduledTask -TaskName "GolfWithJim - GolfNow from PC"
  $out += "First run started. Progress log: $env:LOCALAPPDATA\GolfWithJim\golfnow-from-pc-log.txt"
} catch { $out += "NOT done - $($_.Exception.Message)" }
$out | Out-File -Encoding utf8 $log
$out | ForEach-Object { Write-Host $_ }

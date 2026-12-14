# Starts the mailbox checker now and at every sign-in (shortcut in the Startup folder).
# To undo: delete "Dispatch Mailbox Checker.lnk" from shell:startup and stop the node process on port 8790.
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbs = Join-Path $dir 'start-checker.vbs'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'

$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Dispatch Mailbox Checker.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$shortcut.TargetPath = $wscript
$shortcut.Arguments = '"' + $vbs + '"'
$shortcut.WorkingDirectory = $dir
$shortcut.Description = 'Dispatch mailbox checker (tools/mailbox-checker)'
$shortcut.Save()
Write-Output "Startup shortcut: $lnk"

if (Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue) {
  Write-Output 'Checker already running on port 8790'
} else {
  Start-Process -FilePath $wscript -ArgumentList ('"' + $vbs + '"') -WorkingDirectory $dir
  Start-Sleep -Seconds 4
  if (Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue) {
    Write-Output 'Checker started on port 8790'
  } else {
    Write-Output 'Checker did not start; see data\checker.log'
  }
}

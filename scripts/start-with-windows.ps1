# Puts Masareef in your Startup folder, so it starts when you sign in to Windows.
# Run it with -Remove to take it out again.
param([switch]$Remove)

$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Masareef.lnk'

if ($Remove) {
  if (Test-Path $link) { Remove-Item $link }
  'Masareef no longer starts with Windows.'
  return
}

$root = Split-Path $PSScriptRoot
$node = (Get-Command node.exe).Source
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
# conhost --headless runs it with no window at all.
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$node`" scripts\keep-running.mjs --open"
$shortcut.WorkingDirectory = $root
$shortcut.Description = 'Masareef'
$shortcut.Save()
"Masareef will start when you sign in: $link"

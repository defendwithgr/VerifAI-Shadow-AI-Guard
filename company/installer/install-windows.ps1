# VerifAI Security Operations Center - Windows installer for Chrome, Edge and Brave
$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "extension"
$dest = Join-Path $env:LOCALAPPDATA "ShadowAIGuard\extension"
Write-Host "== VerifAI Security Operations Center installer ==" -ForegroundColor Yellow
if (!(Test-Path (Join-Path $src "manifest.json"))) { Write-Host "ERROR: 'extension' folder not found next to installer." -ForegroundColor Red; exit 1 }
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Recurse -Force "$src\*" $dest
Write-Host "[OK] Extension files copied to $dest"
Set-Clipboard -Value $dest
Write-Host "[OK] Folder path copied to clipboard (paste it in 'Load unpacked')."

$browsers = @(
  @{ Name="Google Chrome";  Exe=@("$env:ProgramFiles\Google\Chrome\Application\chrome.exe","${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe","$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"); Page="chrome://extensions" },
  @{ Name="Microsoft Edge"; Exe=@("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe","$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"); Page="edge://extensions" },
  @{ Name="Brave";          Exe=@("$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe","$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"); Page="brave://extensions" }
)
$found = 0
$shell = New-Object -ComObject WScript.Shell
foreach ($b in $browsers) {
  $exe = $b.Exe | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (!$exe) { Write-Host "[--] $($b.Name) not found, skipped"; continue }
  $found++
  # Desktop shortcut that always starts the browser with the extension loaded
  $lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "$($b.Name) (VerifAI Security Operations Center).lnk"))
  $lnk.TargetPath = $exe
  $lnk.Arguments = "--load-extension=`"$dest`""
  $lnk.Save()
  Start-Process $exe -ArgumentList "--load-extension=`"$dest`"", $b.Page
  Write-Host "[OK] $($b.Name): launched with extension + desktop shortcut created" -ForegroundColor Green
}
if ($found -eq 0) { Write-Host "No supported browser found (Chrome, Edge, Brave)." -ForegroundColor Red; exit 1 }
Start-Process explorer.exe $dest
Write-Host ""
Write-Host "If the extension is not listed on the extensions page (newer Chrome versions block auto-loading):" -ForegroundColor Yellow
Write-Host "  1. Turn ON 'Developer mode' (top-right)"
Write-Host "  2. Click 'Load unpacked'"
Write-Host "  3. Press Ctrl+V to paste the folder path and click 'Select Folder'"
Write-Host "Done."

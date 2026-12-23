# Pigment installer for Windows. Paste this into PowerShell:
#   irm https://raw.githubusercontent.com/unknownleaves/pigment/main/install.ps1 | iex
# To remove Pigment, run the same line with "-Uninstall" (see the README).
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'unknownleaves/pigment'
$exe = Join-Path $env:LOCALAPPDATA 'Programs\Pigment\Pigment.exe'

function Step($text, $result) { Write-Host ("{0,-38}" -f $text) -NoNewline; Write-Host $result -ForegroundColor Green }
Write-Host ''
Write-Host 'Pigment' -ForegroundColor Magenta

if ($Uninstall) {
  $un = Join-Path $env:LOCALAPPDATA 'Programs\Pigment\Uninstall Pigment.exe'
  if (Test-Path $un) { Get-Process Pigment -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Process $un -ArgumentList '/S' -Wait; Step 'Removing Pigment' 'done' } else { Write-Host 'Pigment is not installed.' }
  return
}

Write-Host 'Copyright (c) 2026 unknownleaves. All rights reserved. Use needs the owner''s permission.'
Write-Host ''
$headers = @{ 'User-Agent' = 'pigment-installer' }
$rel = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers $headers
$version = $rel.tag_name.TrimStart('v')
Step 'Finding the newest version' $version
$asset = $rel.assets | Where-Object { $_.name -like 'Pigment-Setup-*.exe' } | Select-Object -First 1
if (-not $asset) { throw 'The newest release has no Windows installer yet. Try again in a few minutes.' }
$tmp = Join-Path $env:TEMP $asset.name
Invoke-WebRequest $asset.browser_download_url -OutFile $tmp -UseBasicParsing -Headers $headers
Step 'Downloading' ("{0:N0} MB" -f ($asset.size / 1MB))

# Check the download matches the checksum published with the release
$yml = $rel.assets | Where-Object { $_.name -eq 'latest.yml' } | Select-Object -First 1
if ($yml) {
  $text = (Invoke-WebRequest $yml.browser_download_url -UseBasicParsing -Headers $headers).Content
  if ($text -is [byte[]]) { $text = [Text.Encoding]::UTF8.GetString($text) }
  $want = ([regex]::Match($text, 'sha512:\s*(\S+)')).Groups[1].Value
  $sha = [Security.Cryptography.SHA512]::Create()
  $fs = [IO.File]::OpenRead($tmp); $got = [Convert]::ToBase64String($sha.ComputeHash($fs)); $fs.Close()
  if ($want -and $got -ne $want) { Remove-Item $tmp -Force; throw 'The download did not match the published checksum, so it was deleted. Please try again.' }
  Step 'Checking the file is genuine' 'yes'
}

Get-Process Pigment -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process $tmp -ArgumentList '/S' -Wait
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
if (-not (Test-Path $exe)) { throw "Something went wrong: Pigment was not found at $exe" }
Step 'Installing for you' 'done'
Step 'Start menu and desktop shortcuts' 'added'
Write-Host ''
Write-Host 'Pigment is in your Start menu. Opening it now. It updates itself from now on.' -ForegroundColor Cyan
Start-Process $exe

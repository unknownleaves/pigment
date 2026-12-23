# Pigment key maker, for the owner only.
# First run: makes your private signing key on this PC, unlocks Pigment here forever and shows a public code.
# Later runs: makes a key for someone else.
param([string]$Name, [int]$Days = -1, [switch]$Quiet)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$dir = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Pigment Owner'
$priv = Join-Path $dir 'signing-key.dat'
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
function To64([byte[]]$b) { [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_') }
function Open-Key {
  $raw = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($priv), $null, $scope)
  $k = [Security.Cryptography.CngKey]::Import($raw, [Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob)
  New-Object Security.Cryptography.ECDsaCng($k)
}
function New-PigmentKey([string]$who, [long]$until) {
  $info = [ordered]@{ n = $who; e = $until; i = [Guid]::NewGuid().ToString('N').Substring(0, 8) } | ConvertTo-Json -Compress
  $body = 'PIG1.' + (To64 ([Text.Encoding]::UTF8.GetBytes($info)))
  $ec = Open-Key
  $sig = $ec.SignData([Text.Encoding]::UTF8.GetBytes($body), [Security.Cryptography.HashAlgorithmName]::SHA256)
  $body + '.' + (To64 $sig)
}
function PublicCode {
  $b = (Open-Key).Key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
  $head = [byte[]](0x30,0x59,0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07,0x03,0x42,0x00,0x04)
  To64 ([byte[]]($head + $b[8..71]))
}
function Copy-Text($t) { try { Set-Clipboard -Value $t } catch {} }
$utf8 = New-Object Text.UTF8Encoding($false)
Write-Host ''
Write-Host 'Pigment key maker' -ForegroundColor Magenta

if (-not (Test-Path $priv)) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  $p = New-Object Security.Cryptography.CngKeyCreationParameters
  $p.ExportPolicy = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
  $k = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256, $null, $p)
  $raw = $k.Export([Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob)
  [IO.File]::WriteAllBytes($priv, [Security.Cryptography.ProtectedData]::Protect($raw, $null, $scope))
  $mine = New-PigmentKey 'Owner' 0
  [IO.File]::WriteAllText((Join-Path $dir 'My own key.txt'), $mine, $utf8)
  $app = Join-Path $env:APPDATA 'Pigment'
  New-Item -ItemType Directory -Force $app | Out-Null
  [IO.File]::WriteAllText((Join-Path $app 'license.key'), $mine, $utf8)
  $code = PublicCode
  Copy-Text $code
  Write-Host 'Your signing key is saved on this PC, locked to your Windows account.' -ForegroundColor Green
  Write-Host "Your own key never expires. It is in: $dir\My own key.txt"
  Write-Host ''
  Write-Host 'PUBLIC CODE (safe to share, already copied). Paste this into the chat with Claude:' -ForegroundColor Cyan
  Write-Host $code
  return
}

if (-not $Name) {
  Write-Host "Your public code (safe to share): $(PublicCode)" -ForegroundColor DarkGray
  $Name = Read-Host 'Who is this key for? (their name)'
  if (-not $Name.Trim()) { Write-Host 'No name given, so no key was made.'; return }
}
if ($Days -lt 0) { $d = Read-Host 'How many days should it last? (press Enter for forever)'; $Days = if ($d.Trim()) { [int]$d } else { 0 } }
$until = if ($Days -gt 0) { [DateTimeOffset]::UtcNow.AddDays($Days).ToUnixTimeMilliseconds() } else { 0 }
$key = New-PigmentKey $Name.Trim() $until
Copy-Text $key
$ends = if ($Days -gt 0) { (Get-Date).AddDays($Days).ToString('yyyy-MM-dd') } else { 'never' }
[pscustomobject]@{ Name = $Name.Trim(); Made = (Get-Date).ToString('yyyy-MM-dd'); Ends = $ends; Key = $key } | Export-Csv (Join-Path $dir 'Keys I have given out.csv') -Append -NoTypeInformation -Encoding UTF8
Write-Host "Key for $($Name.Trim()), ends: $ends. It is copied, ready to send:" -ForegroundColor Green
Write-Host $key

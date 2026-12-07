# Add or remove dsh-pitwall from the profile's dsh.profile.bundles list.
# Idempotent, backs up first, verifies by reading back. Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File enable-rollback.ps1 -Action check
#   powershell -NoProfile -ExecutionPolicy Bypass -File enable-rollback.ps1 -Action enable
#   powershell -NoProfile -ExecutionPolicy Bypass -File enable-rollback.ps1 -Action disable
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('enable', 'disable', 'check')]
  [string]$Action
)
$ErrorActionPreference = 'Stop'
$pkg    = 'C:\Users\Administrator\.dsh\profiles\desktop\package.json'
$name   = 'dsh-pitwall'
# Before the crash the bundle sat right after dsh-desensitize
# (see package.json.bak-sessicon-20261204-0949).
$anchor = 'dsh-desensitize'

if (-not (Test-Path $pkg)) { Write-Host "FAIL package.json not found: $pkg"; exit 2 }
$j = Get-Content $pkg -Raw | ConvertFrom-Json
$bundles = @($j.dsh.profile.bundles)
$has = $bundles -contains $name

if ($Action -eq 'check') {
  $state = if ($has) { 'PRESENT' } else { 'ABSENT' }
  Write-Host ("bundles={0} {1} {2}" -f $bundles.Count, $name, $state)
  exit 0
}

if ($Action -eq 'enable' -and $has)   { Write-Host "OK already present (bundles=$($bundles.Count))"; exit 0 }
if ($Action -eq 'disable' -and -not $has) { Write-Host "OK already absent (bundles=$($bundles.Count))"; exit 0 }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$bak = "$pkg.bak-pitwall-$Action-$stamp"
Copy-Item $pkg $bak -Force
Write-Host "backup -> $bak"

$list = New-Object System.Collections.ArrayList
foreach ($b in $bundles) { [void]$list.Add($b) }

if ($Action -eq 'enable') {
  $idx = $list.IndexOf($anchor)
  if ($idx -ge 0) { $list.Insert($idx + 1, $name) } else { [void]$list.Add($name) }
} else {
  # Drop it from bundles only; keep the dependencies entry so it can be re-enabled anytime.
  while ($list.Contains($name)) { $list.Remove($name) }
}

$j.dsh.profile.bundles = @($list)
$json = $j | ConvertTo-Json -Depth 40
$json = $json -replace "`r`n", "`n"
if (-not $json.EndsWith("`n")) { $json += "`n" }
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($pkg, $json, $utf8)

$after = @((Get-Content $pkg -Raw | ConvertFrom-Json).dsh.profile.bundles)
$ok = if ($Action -eq 'enable') { $after -contains $name } else { -not ($after -contains $name) }
if ($ok) {
  $pos = if ($Action -eq 'enable') { [array]::IndexOf(@($after), $name) + 1 } else { 0 }
  Write-Host ("OK {0} done. bundles={1} position={2}" -f $Action, $after.Count, $pos)
  Write-Host "NOTE: quit DSH and reopen - the host half does not hot reload."
  exit 0
} else {
  Copy-Item $bak $pkg -Force
  Write-Host "FAIL read-back check failed, rolled back from backup"
  exit 1
}

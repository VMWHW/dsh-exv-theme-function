# Prints the Chromium OSCrypt AES-256 key used by the Netease client (base64, single line).
# The key comes from LocalPrefs.json -> os_crypt.encrypted_key ("DPAPI" prefix + DPAPI blob),
# unprotected for the current Windows user. Nothing is persisted.
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Security } catch { }
$root = Join-Path $env:LOCALAPPDATA 'Netease\CloudMusic'
$prefs = $null
Get-ChildItem $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'webapp*' } | ForEach-Object {
  $candidate = Join-Path $_.FullName 'LocalPrefs.json'
  if (-not $prefs -and (Test-Path $candidate)) { $prefs = $candidate }
}
if (-not $prefs) { [Console]::Out.WriteLine('{"ok":false,"reason":"no-prefs"}'); exit 0 }
try {
  $json = Get-Content -Raw -LiteralPath $prefs | ConvertFrom-Json
  $encoded = $json.os_crypt.encrypted_key
  $raw = [Convert]::FromBase64String($encoded)
  if ($raw[0] -ne 68 -or $raw[1] -ne 80 -or $raw[2] -ne 65 -or $raw[3] -ne 80 -or $raw[4] -ne 73) {
    [Console]::Out.WriteLine('{"ok":false,"reason":"not-dpapi"}'); exit 0
  }
  $blob = New-Object byte[] ($raw.Length - 5)
  [Array]::Copy($raw, 5, $blob, 0, $blob.Length)
  $key = [System.Security.Cryptography.ProtectedData]::Unprotect($blob, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  [Console]::Out.WriteLine((@{ ok = $true; key = [Convert]::ToBase64String($key) } | ConvertTo-Json -Compress))
} catch {
  [Console]::Out.WriteLine('{"ok":false,"reason":"dpapi-failed"}')
}

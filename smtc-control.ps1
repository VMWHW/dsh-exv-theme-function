# One-shot SMTC control action for the EXV music widget.
# Usage: powershell -File smtc-control.ps1 toggle|next|previous
param([string]$Action = 'toggle')
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() |
  Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
$manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$smtc = $null
foreach ($s in @($manager.GetSessions())) {
  if ($s.SourceAppUserModelId -like '*cloudmusic*') { $smtc = $s; break }
}
if ($null -eq $smtc) { [Console]::Out.WriteLine('{"ok":false,"reason":"no-session"}'); exit 0 }
$ok = $false
switch ($Action) {
  'toggle' { $ok = Await ($smtc.TryTogglePlayPauseAsync()) ([bool]) }
  'next' { $ok = Await ($smtc.TrySkipNextAsync()) ([bool]) }
  'previous' { $ok = Await ($smtc.TrySkipPreviousAsync()) ([bool]) }
  default { [Console]::Out.WriteLine('{"ok":false,"reason":"bad-action"}'); exit 0 }
}
[Console]::Out.WriteLine((@{ ok = [bool]$ok; action = $Action } | ConvertTo-Json -Compress))

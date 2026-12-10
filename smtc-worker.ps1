# SMTC worker for the EXV music widget (ASCII only on purpose: PS 5.1 reads BOM-less as ANSI).
# Prints one JSON line every 500 ms for the Netease Cloud Music session.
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

function Emit($obj) {
  $json = $obj | ConvertTo-Json -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
  [Console]::Out.WriteLine()
}

while ($true) {
  $smtc = $null
  foreach ($s in @($manager.GetSessions())) {
    if ($s.SourceAppUserModelId -like '*cloudmusic*') { $smtc = $s; break }
  }
  if ($null -ne $smtc) {
    $mp = Await ($smtc.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info = $smtc.GetPlaybackInfo()
    $controls = $info.Controls
    Emit ([ordered]@{
      connected = $true
      playing = ($info.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
      status = "$($info.PlaybackStatus)"
      title = "$($mp.Title)"
      artist = "$($mp.Artist)"
      app = "$($smtc.SourceAppUserModelId)"
      canToggle = [bool]$controls.IsPlayPauseToggleEnabled
      canNext = [bool]$controls.IsNextEnabled
      canPrevious = [bool]$controls.IsPreviousEnabled
    })
  } else {
    Emit ([ordered]@{ connected = $false; playing = $false; status = 'Closed'; title = ''; artist = ''; app = ''; canToggle = $false; canNext = $false; canPrevious = $false })
  }
  Start-Sleep -Milliseconds 500
}

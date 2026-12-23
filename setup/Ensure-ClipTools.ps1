# Tasse AI – automatische lokale Clip-Werkzeuge
# Hash-verified downloads from the official FFmpeg, whisper.cpp and Hugging Face releases.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'Automatische Clip-Einrichtung ist nur für Windows vorgesehen.' }
if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'Automatische Clip-Einrichtung benötigt Windows x64.' }
$Root = Join-Path $env:LOCALAPPDATA 'TasseAI'
$Tools = Join-Path $Root 'tools'
$Downloads = Join-Path $Root 'downloads'
$Models = Join-Path $Root 'models\whisper'
$FfmpegHome = Join-Path $Tools 'ffmpeg'
$WhisperHome = Join-Path $Tools 'whisper'
$FfmpegArchiveName = 'ffmpeg-master-latest-win64-lgpl.zip'
$FfmpegApi = 'https://api.github.com/repos/FFmpeg-Builds/FFmpeg-Builds/releases/tags/latest'
$WhisperArchiveName = 'whisper-bin-x64.zip'
$WhisperUrl = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip'
$WhisperSha256 = 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b'
$WhisperModelName = 'ggml-small.bin'
$WhisperModelUrl = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-small.bin'
$WhisperModelSha256 = '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b'
New-Item -ItemType Directory -Force -Path $Tools, $Downloads, $Models | Out-Null
$script:ClipStep = 0
function Write-Step([string]$Message) {
  $script:ClipStep++
  Write-Host ''
  Write-Host ('  ┌─ CLIP TOOLS / {0:00} ───────────────────────────────────────────────────' -f $script:ClipStep) -ForegroundColor DarkCyan
  Write-Host ('  │  ' + $Message) -ForegroundColor Cyan
  Write-Host '  └───────────────────────────────────────────────────────────────────────' -ForegroundColor DarkCyan
}
function Invoke-ClipDownload([string]$Url, [string]$Destination, [string]$Label, [int]$TimeoutSec = 1800) {
  $partialDestination = $Destination + '.partial'
  $existingBytes = 0L
  if (Test-Path -LiteralPath $partialDestination -PathType Leaf) {
    try { $existingBytes = [long](Get-Item -LiteralPath $partialDestination).Length } catch { $existingBytes = 0L }
  }

  $request = [System.Net.HttpWebRequest]::Create($Url)
  $request.Method = 'GET'
  $request.UserAgent = 'TasseAI-Setup'
  $request.AllowAutoRedirect = $true
  $request.Timeout = [int]([Math]::Min([int]::MaxValue, [long]$TimeoutSec * 1000))
  $request.ReadWriteTimeout = 600000
  if ($existingBytes -gt 0) { $request.AddRange($existingBytes) }

  $response = $null
  $inputStream = $null
  $outputStream = $null
  $downloaded = 0L
  $totalBytes = 0L
  $lastPercent = -1
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  try {
    $response = $request.GetResponse()
    $append = $false
    if ($existingBytes -gt 0 -and $response.StatusCode -eq [System.Net.HttpStatusCode]::PartialContent) {
      $rangeHeader = [string]$response.Headers['Content-Range']
      if ($rangeHeader -notmatch '^bytes\s+(\d+)-') {
        throw 'Der Server lieferte einen ungültigen Content-Range-Header.'
      }
      if ([long]$Matches[1] -ne $existingBytes) {
        Remove-Item -LiteralPath $partialDestination -Force -ErrorAction SilentlyContinue
        throw 'Der Clip-Download wurde an einer unerwarteten Byteposition fortgesetzt; der Teil-Download wurde verworfen.'
      }
      $append = $true
      $downloaded = $existingBytes
    } elseif ($existingBytes -gt 0) {
      Write-Host '  Der Server unterstützt keine Fortsetzung; der Download beginnt erneut.' -ForegroundColor Yellow
    }

    $contentLength = [long]$response.ContentLength
    if ($contentLength -gt 0) { $totalBytes = $downloaded + $contentLength }
    $inputStream = $response.GetResponseStream()
    $mode = if ($append) { [System.IO.FileMode]::Append } else { [System.IO.FileMode]::Create }
    $outputStream = [System.IO.File]::Open($partialDestination, $mode, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    $buffer = New-Object byte[] (1024 * 1024)
    while (($read = $inputStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $outputStream.Write($buffer, 0, $read)
      $downloaded += $read
      if ($totalBytes -gt 0) {
        $percent = [int][Math]::Min(100, [Math]::Floor(($downloaded / [double]$totalBytes) * 100))
        if ($percent -ne $lastPercent) {
          $rate = (($downloaded - $existingBytes) / 1MB) / [Math]::Max(0.1, $timer.Elapsed.TotalSeconds)
          Write-Progress -Id 3 -Activity ('TASSE AI  /  ' + $Label) -Status ('{0}%  ·  {1:N0}/{2:N0} MB  ·  {3:N1} MB/s' -f $percent, ($downloaded / 1MB), ($totalBytes / 1MB), $rate) -PercentComplete $percent
          $lastPercent = $percent
        }
      }
    }
    $outputStream.Flush()
    if ($totalBytes -gt 0 -and $downloaded -ne $totalBytes) {
      throw ('Download unvollständig: {0:N0} von {1:N0} Bytes empfangen.' -f $downloaded, $totalBytes)
    }
  } catch {
    $failedResponse = $_.Exception.Response
    if ($failedResponse -and [int]$failedResponse.StatusCode -eq 416) {
      Remove-Item -LiteralPath $partialDestination -Force -ErrorAction SilentlyContinue
      Write-Host '  Der alte Teil-Download war nicht fortsetzbar und wurde verworfen.' -ForegroundColor Yellow
    }
    throw ('{0}: {1}' -f $Label, $_.Exception.Message)
  } finally {
    Write-Progress -Id 3 -Activity ('TASSE AI  /  ' + $Label) -Completed
    $timer.Stop()
    if ($outputStream) { $outputStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($response) { $response.Dispose() }
  }

  if (!(Test-Path -LiteralPath $partialDestination -PathType Leaf)) {
    throw ($Label + ': Die temporäre Download-Datei fehlt.')
  }
  Move-Item -LiteralPath $partialDestination -Destination $Destination -Force
  Write-Host ('     ✓ ' + $Label + ' empfangen: {0:N1} MB.' -f ($downloaded / 1MB)) -ForegroundColor Green
}
function Test-Hash([string]$Path, [string]$Expected) {
  if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
  try { return ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Expected.ToUpperInvariant()) } catch { return $false }
}
function Get-AssetUrl($Release, [string]$Name) {
  $asset = @($Release.assets) | Where-Object { $_.name -eq $Name } | Select-Object -First 1
  if (!$asset -or !$asset.browser_download_url) { throw ('Offizielles Release-Asset fehlt: ' + $Name) }
  return [string]$asset.browser_download_url
}
function Get-ExpectedChecksum([string]$ChecksumFile, [string]$FileName) {
  $pattern = '^\s*([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($FileName) + '\s*$'
  $line = Get-Content -LiteralPath $ChecksumFile | Where-Object { $_ -match $pattern } | Select-Object -First 1
  if (!$line -or $line -notmatch '^\s*([a-fA-F0-9]{64})') { throw ('SHA-256-Prüfsumme für ' + $FileName + ' fehlt.') }
  return $Matches[1].ToUpperInvariant()
}
function Invoke-NativeVersionCheck([string]$Executable, [string[]]$Arguments, [string]$Label) {
  $process = New-Object System.Diagnostics.Process
  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = $Executable
  $startInfo.Arguments = ($Arguments -join ' ')
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $process.StartInfo = $startInfo

  try {
    # Drain both redirected streams asynchronously. This avoids closing the
    # native process output early and works with Windows PowerShell 5.1.
    if (!$process.Start()) { throw 'Der Prozessstart wurde vom Betriebssystem nicht bestätigt.' }
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    if (!$process.WaitForExit(30000)) {
      try { $process.Kill() } catch { }
      throw 'Zeitüberschreitung: Der Versions-/Hilfetest hat nach 30 Sekunden nicht beendet.'
    }
    $stdoutText = $stdoutTask.GetAwaiter().GetResult()
    $stderrText = $stderrTask.GetAwaiter().GetResult()
    $exitCode = $process.ExitCode
  } catch {
    $detail = $_.Exception.Message
    try { $process.Dispose() } catch { }
    throw ("{0} konnte nicht gestartet oder ausgelesen werden: {1}" -f $Label, $detail)
  }
  $process.Dispose()

  $outputText = [string]$stdoutText
  if ($stderrText) {
    if ($outputText) { $outputText += [Environment]::NewLine }
    $outputText += [string]$stderrText
  }
  if ($exitCode -ne 0) {
    $detail = $outputText.Trim()
    if ($detail.Length -gt 1800) { $detail = $detail.Substring(0, 1800) + ' …' }
    if (!$detail) { $detail = 'Das Programm hat keine Fehlermeldung ausgegeben.' }
    throw ("{0} konnte nicht erfolgreich ausgeführt werden (Exit-Code {1}). Ausgabe: {2}" -f $Label, $exitCode, $detail)
  }

  $lines = @($outputText -split '\r?\n' | Where-Object { $_.Trim() })
  $firstLine = if ($lines.Count -gt 0) { [string]$lines[0] } else { $Label + ' wurde gestartet.' }
  return [pscustomobject]@{ ExitCode = $exitCode; Output = $outputText; FirstLine = $firstLine }
}
function Download-Checked([string]$Url, [string]$Destination, [string]$ExpectedSha, [string]$Label) {
  if (Test-Hash $Destination $ExpectedSha) { Write-Host ('  ' + $Label + ' ist bereits vollständig vorhanden.') -ForegroundColor Green; return }
  Remove-Item -LiteralPath $Destination -Force -ErrorAction SilentlyContinue
  Write-Host ('  Lade ' + $Label + ' herunter …') -ForegroundColor Gray
  Invoke-ClipDownload -Url $Url -Destination $Destination -Label $Label -TimeoutSec 1800
  if (!(Test-Hash $Destination $ExpectedSha)) { Remove-Item -LiteralPath $Destination -Force -ErrorAction SilentlyContinue; throw ('SHA-256-Prüfung für ' + $Label + ' fehlgeschlagen. Datei wurde verworfen.') }
  Write-Host ('  ' + $Label + ' wurde geprüft.') -ForegroundColor Green
}
$FfmpegExe = Join-Path $FfmpegHome 'ffmpeg.exe'
$FfprobeExe = Join-Path $FfmpegHome 'ffprobe.exe'
$FfmpegReady = $false
if ((Test-Path $FfmpegExe) -and (Test-Path $FfprobeExe)) {
  try {
    $null = Invoke-NativeVersionCheck $FfmpegExe @('-version') 'Vorhandenes FFmpeg'
    $null = Invoke-NativeVersionCheck $FfprobeExe @('-version') 'Vorhandenes FFprobe'
    $FfmpegReady = $true
  } catch {
    $FfmpegReady = $false
    Write-Host ('  Vorhandene FFmpeg-Dateien sind nicht startbar und werden repariert: ' + $_.Exception.Message) -ForegroundColor Yellow
  }
}
if (!$FfmpegReady) {
  Write-Step 'Installiere FFmpeg und FFprobe (einmalig) …'
  $release = Invoke-RestMethod -Uri $FfmpegApi -Headers @{ 'User-Agent' = 'TasseAI-Setup'; 'Accept' = 'application/vnd.github+json' } -TimeoutSec 30
  if ($release.prerelease -eq $true -or $release.tag_name -ne 'latest') { throw 'Das FFmpeg-Release ist nicht das erwartete Auto-Build.' }
  $zipUrl = Get-AssetUrl $release $FfmpegArchiveName
  $checksUrl = Get-AssetUrl $release 'checksums.sha256'
  $checksPath = Join-Path $Downloads 'ffmpeg-checksums.sha256'
  Invoke-ClipDownload -Url $checksUrl -Destination $checksPath -Label 'FFmpeg SHA-256-Liste' -TimeoutSec 120
  $expected = Get-ExpectedChecksum $checksPath $FfmpegArchiveName
  $zipPath = Join-Path $Downloads $FfmpegArchiveName
  Download-Checked $zipUrl $zipPath $expected 'FFmpeg'
  $temp = Join-Path $Tools ('ffmpeg-extract-' + [guid]::NewGuid().ToString('N'))
  try {
    Expand-Archive -LiteralPath $zipPath -DestinationPath $temp -Force
    $ffmpegFound = Get-ChildItem -LiteralPath $temp -Filter 'ffmpeg.exe' -File -Recurse | Select-Object -First 1
    $ffprobeFound = Get-ChildItem -LiteralPath $temp -Filter 'ffprobe.exe' -File -Recurse | Select-Object -First 1
    if (!$ffmpegFound -or !$ffprobeFound) { throw 'Das FFmpeg-Archiv enthält nicht beide Programme.' }
    $sourceBin = $ffmpegFound.Directory.FullName
    if ($ffprobeFound.Directory.FullName -ne $sourceBin) { throw 'FFmpeg und FFprobe liegen unerwartet in unterschiedlichen Ordnern.' }
    $stage = Join-Path $Tools 'ffmpeg-installing'
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    Copy-Item -Path (Join-Path $sourceBin '*') -Destination $stage -Recurse -Force
    Remove-Item -LiteralPath $FfmpegHome -Recurse -Force -ErrorAction SilentlyContinue
    Move-Item -LiteralPath $stage -Destination $FfmpegHome
  } finally { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue }
}
if (!(Test-Path $FfmpegExe) -or !(Test-Path $FfprobeExe)) { throw 'FFmpeg/FFprobe konnten nicht bereitgestellt werden.' }
$ffmpegCheck = Invoke-NativeVersionCheck $FfmpegExe @('-version') 'FFmpeg'
$ffprobeCheck = Invoke-NativeVersionCheck $FfprobeExe @('-version') 'FFprobe'
Write-Host ('  ' + $ffmpegCheck.FirstLine) -ForegroundColor Green
Write-Host '  FFprobe ist startbereit.' -ForegroundColor Green
$WhisperExe = Join-Path $WhisperHome 'whisper-cli.exe'
$WhisperReady = $false
if (Test-Path $WhisperExe) {
  try {
    $null = Invoke-NativeVersionCheck $WhisperExe @('--help') 'Vorhandenes whisper-cli'
    $WhisperReady = $true
  } catch {
    $WhisperReady = $false
    Write-Host ('  Vorhandenes whisper-cli ist nicht startbar und wird repariert: ' + $_.Exception.Message) -ForegroundColor Yellow
  }
}
if (!$WhisperReady) {
  Write-Step 'Installiere whisper.cpp …'
  $zipPath = Join-Path $Downloads $WhisperArchiveName
  Download-Checked $WhisperUrl $zipPath $WhisperSha256 'whisper.cpp'
  $temp = Join-Path $Tools ('whisper-extract-' + [guid]::NewGuid().ToString('N'))
  try {
    Expand-Archive -LiteralPath $zipPath -DestinationPath $temp -Force
    $cliFound = Get-ChildItem -LiteralPath $temp -Filter 'whisper-cli.exe' -File -Recurse | Select-Object -First 1
    if (!$cliFound) { throw 'whisper.cpp-Archiv enthält whisper-cli.exe nicht.' }
    $source = $cliFound.Directory.FullName
    $stage = Join-Path $Tools 'whisper-installing'
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    Copy-Item -Path (Join-Path $source '*') -Destination $stage -Recurse -Force
    Remove-Item -LiteralPath $WhisperHome -Recurse -Force -ErrorAction SilentlyContinue
    Move-Item -LiteralPath $stage -Destination $WhisperHome
  } finally { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue }
}
if (!(Test-Path $WhisperExe)) { throw 'whisper-cli.exe wurde nicht korrekt installiert.' }
$null = Invoke-NativeVersionCheck $WhisperExe @('--help') 'whisper-cli.exe'
$ModelPath = Join-Path $Models $WhisperModelName
Download-Checked $WhisperModelUrl $ModelPath $WhisperModelSha256 'Whisper-Sprachmodell (klein, mehrsprachig)'
$manifest = [ordered]@{
  installedAt = (Get-Date).ToString('o')
  ffmpeg = $FfmpegExe
  ffprobe = $FfprobeExe
  whisperCli = $WhisperExe
  whisperModel = $ModelPath
  whisperModelSha256 = $WhisperModelSha256
  whisperBuild = 'b5907'
}
$manifestPath = Join-Path $Root 'clip-tools.json'
[System.IO.File]::WriteAllText($manifestPath, (ConvertTo-Json $manifest -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
Write-Step 'Alle Clip-Werkzeuge sind installiert und geprüft.'
Write-Host '  FFmpeg · FFprobe · whisper.cpp · mehrsprachiges Whisper-Modell' -ForegroundColor Green

# Tasse AI – One-click Windows setup / repair
# Runs in the current user's account. No permanent administrator rights required.
# Ollama installer is downloaded from official Ollama/GitHub release sources and
# Authenticode-verified before execution.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$LocalRoot = Join-Path $env:LOCALAPPDATA 'TasseAI'
$ToolsRoot = Join-Path $LocalRoot 'tools'
$DownloadsRoot = Join-Path $LocalRoot 'downloads'
$LogsRoot = Join-Path $LocalRoot 'logs'
$NodeVersion = 'v26.15.1'
$NodeFolder = "node-$NodeVersion-win-x64"
$NodeHome = Join-Path $ToolsRoot $NodeFolder
$NodeZipName = "$NodeFolder.zip"
$NodeZipUrl = "https://nodejs.org/dist/$NodeVersion/$NodeZipName"
$NodeChecksumsUrl = "https://nodejs.org/dist/$NodeVersion/SHASUMS256.txt"
$OllamaStableApi = 'https://api.github.com/repos/ollama/ollama/releases/latest'
$OllamaOfficialDownload = 'https://ollama.com/download/OllamaSetup.exe'
$ModelName = 'qwen3:4b'
$ModelFileName = 'Qwen3-4B-Q4_K_M.gguf'
$ModelUrl = 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf'
$ModelSha256 = '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5'
$SetupVersion = '0.5.2-alpha.1'
$ModelRoot = Join-Path $LocalRoot 'models'
$script:OllamaExe = $null

New-Item -ItemType Directory -Force -Path $ToolsRoot, $DownloadsRoot, $LogsRoot | Out-Null
$LogFile = Join-Path $LogsRoot ("setup-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
try { Start-Transcript -Path $LogFile -Append | Out-Null } catch { }

$script:SetupPhase = 0

function Write-TasseHeader {
  Clear-Host
  Write-Host ''
  Write-Host '  ╔══════════════════════════════════════════════════════════════════════╗' -ForegroundColor DarkCyan
  Write-Host '  ║                                                                      ║' -ForegroundColor DarkCyan
  Write-Host '  ║   T A S S E   A I                                      BOOT SEQUENCE ║' -ForegroundColor Magenta
  Write-Host '  ║   LOCAL AI WORKSTATION  /  WINDOWS 11                               ║' -ForegroundColor White
  Write-Host '  ║                                                                      ║' -ForegroundColor DarkCyan
  Write-Host '  ╚══════════════════════════════════════════════════════════════════════╝' -ForegroundColor DarkCyan
  Write-Host ''
  Write-Host '   CHECK  →  DOWNLOAD  →  VERIFY  →  INSTALL  →  LAUNCH' -ForegroundColor Cyan
  Write-Host '   Nur fehlende Komponenten werden geladen. Vorhandene Installationen bleiben erhalten.' -ForegroundColor Gray
  Write-Host '   Modell und ausführbare Downloads werden vor der Verwendung geprüft.' -ForegroundColor Gray
  Write-Host ''
}

function Write-Step([string]$Message) {
  $script:SetupPhase++
  Write-Host ''
  Write-Host ('  ┌─ PHASE {0:00} ─────────────────────────────────────────────────────────' -f $script:SetupPhase) -ForegroundColor DarkCyan
  Write-Host ('  │  ' + $Message) -ForegroundColor Cyan
  Write-Host '  └───────────────────────────────────────────────────────────────────────' -ForegroundColor DarkCyan
}
function Write-Info([string]$Message) { Write-Host ('     › ' + $Message) -ForegroundColor Gray }
function Write-Warn([string]$Message) { Write-Host ('     ! ' + $Message) -ForegroundColor Yellow }

function Invoke-TasseDownload {
  param(
    [Parameter(Mandatory=$true)][string]$Uri,
    [Parameter(Mandatory=$true)][string]$Destination,
    [Parameter(Mandatory=$true)][string]$Label,
    [int]$TimeoutSec = 900
  )

  $partialDestination = $Destination + '.partial'
  $existingBytes = 0L
  if (Test-Path -LiteralPath $partialDestination -PathType Leaf) {
    try { $existingBytes = [long](Get-Item -LiteralPath $partialDestination).Length } catch { $existingBytes = 0L }
  }

  $request = [System.Net.HttpWebRequest]::Create($Uri)
  $request.Method = 'GET'
  $request.UserAgent = ('TasseAI-Setup/{0}' -f $SetupVersion)
  $request.AllowAutoRedirect = $true
  $request.Timeout = [int]([Math]::Min([int]::MaxValue, [long]$TimeoutSec * 1000))
  $request.ReadWriteTimeout = 600000
  if ($existingBytes -gt 0) {
    $request.AddRange($existingBytes)
    Write-Info ('Setze unvollständigen Download fort: {0:N1} MB bereits vorhanden.' -f ($existingBytes / 1MB))
  }

  $response = $null
  $inputStream = $null
  $outputStream = $null
  $downloaded = 0L
  $totalBytes = 0L
  $lastPercent = -1
  $lastUpdate = [DateTime]::UtcNow
  $timer = [System.Diagnostics.Stopwatch]::StartNew()

  try {
    $response = $request.GetResponse()
    $append = $false
    if ($existingBytes -gt 0 -and $response.StatusCode -eq [System.Net.HttpStatusCode]::PartialContent) {
      $rangeHeader = [string]$response.Headers['Content-Range']
      if ($rangeHeader -notmatch '^bytes\s+(\d+)-') {
        throw 'Der Server lieferte einen ungültigen Content-Range-Header; der Teil-Download bleibt zur Diagnose erhalten.'
      }
      if ([long]$Matches[1] -ne $existingBytes) {
        Remove-Item -LiteralPath $partialDestination -Force -ErrorAction SilentlyContinue
        throw 'Der Server setzte den Download an einer unerwarteten Byteposition fort; der Teil-Download wurde verworfen.'
      }
      $append = $true
      $downloaded = $existingBytes
    } elseif ($existingBytes -gt 0) {
      Write-Warn 'Der Downloadserver unterstützt keine Fortsetzung. Die Datei wird vollständig neu geladen.'
      $downloaded = 0L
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
          $status = ('{0}%  ·  {1:N0}/{2:N0} MB  ·  {3:N1} MB/s' -f $percent, ($downloaded / 1MB), ($totalBytes / 1MB), $rate)
          Write-Progress -Id 2 -Activity ('TASSE AI  /  ' + $Label) -Status $status -PercentComplete $percent
          $lastPercent = $percent
        }
      } elseif (([DateTime]::UtcNow - $lastUpdate).TotalSeconds -ge 2) {
        $rate = (($downloaded - $existingBytes) / 1MB) / [Math]::Max(0.1, $timer.Elapsed.TotalSeconds)
        Write-Progress -Id 2 -Activity ('TASSE AI  /  ' + $Label) -Status ('{0:N0} MB empfangen  ·  {1:N1} MB/s' -f ($downloaded / 1MB), $rate) -PercentComplete 0
        $lastUpdate = [DateTime]::UtcNow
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
      Write-Warn 'Der gespeicherte Teil-Download war nicht mehr fortsetzbar und wurde verworfen. Beim nächsten Start beginnt er neu.'
    }
    throw ('{0}: {1}' -f $Label, $_.Exception.Message)
  } finally {
    Write-Progress -Id 2 -Activity ('TASSE AI  /  ' + $Label) -Completed
    $timer.Stop()
    if ($outputStream) { $outputStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($response) { $response.Dispose() }
  }

  if (!(Test-Path -LiteralPath $partialDestination -PathType Leaf)) {
    throw ('{0}: Die temporäre Download-Datei fehlt.' -f $Label)
  }
  Move-Item -LiteralPath $partialDestination -Destination $Destination -Force
  Write-Info ('{0} empfangen: {1:N1} MB.' -f $Label, ($downloaded / 1MB))
}

function Fail([string]$Message) { throw $Message }

function Get-OllamaVersion([string]$Exe) {
  if (!$Exe) { return $null }
  try {
    $text = (& $Exe --version 2>&1 | Out-String)
    if ($text -match '(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)') { return $Matches[1] }
  } catch { }
  return $null
}

function ConvertTo-OllamaNumericVersion([string]$Version) {
  if ([string]::IsNullOrWhiteSpace($Version)) { return $null }
  if ($Version -match '^\s*[vV]?(\d+\.\d+\.\d+)') {
    try { return [version]::Parse($Matches[1]) } catch { return $null }
  }
  return $null
}

function Find-Ollama {
  $candidates = @()
  $commands = @(Get-Command 'ollama.exe' -All -ErrorAction SilentlyContinue)
  foreach ($command in $commands) {
    $source = if ($command.Source) { $command.Source } else { $command.Path }
    if ($source) { $candidates += [string]$source }
  }
  if ($env:LOCALAPPDATA) {
    $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe')
    $candidates += (Join-Path $env:LOCALAPPDATA 'Ollama\ollama.exe')
  }
  if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles 'Ollama\ollama.exe') }
  if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} 'Ollama\ollama.exe') }

  $existing = @($candidates | Select-Object -Unique | Where-Object {
    $_ -and (Test-Path -LiteralPath $_ -PathType Leaf)
  })
  if ($existing.Count -eq 0) { return $null }

  # PATH can contain an old copy left behind by a previous install. Prefer
  # the newest valid Ollama binary instead of blindly selecting the first hit.
  $bestPath = [string]$existing[0]
  $bestVersion = $null
  foreach ($candidate in $existing) {
    $versionText = Get-OllamaVersion ([string]$candidate)
    $parsedVersion = ConvertTo-OllamaNumericVersion $versionText
    if ($parsedVersion -and (!$bestVersion -or $parsedVersion -gt $bestVersion)) {
      $bestVersion = $parsedVersion
      $bestPath = [string]$candidate
    }
  }
  return $bestPath
}

function Get-OllamaApiJson([string]$Uri, [int]$TimeoutMs = 8000) {
  $response = $null
  $reader = $null
  try {
    $request = [System.Net.HttpWebRequest]::Create($Uri)
    $request.Method = 'GET'
    $request.Timeout = $TimeoutMs
    $request.ReadWriteTimeout = $TimeoutMs
    $request.Proxy = $null
    $response = $request.GetResponse()
    $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
    $body = $reader.ReadToEnd()
    return (ConvertFrom-Json -InputObject $body)
  } finally {
    if ($reader) { $reader.Dispose() }
    if ($response) { $response.Dispose() }
  }
}

function Test-OllamaApi {
  try {
    $null = Get-OllamaApiJson 'http://127.0.0.1:11434/api/version' 1800
    return $true
  } catch { return $false }
}

function Stop-OllamaProcesses {
  Get-Process -Name 'ollama' -ErrorAction SilentlyContinue | ForEach-Object {
    try { Stop-Process -Id $_.Id -Force -ErrorAction Stop } catch { }
  }
  Start-Sleep -Seconds 2
}

function Start-OllamaServer {
  $script:OllamaExe = Find-Ollama
  if (!$script:OllamaExe) { Fail 'ollama.exe wurde nach der Installation nicht gefunden.' }
  $env:OLLAMA_HOST = '127.0.0.1:11434'
  $env:OLLAMA_NO_CLOUD = '1'
  if (!(Test-OllamaApi)) {
    Write-Info 'Starte den lokalen Ollama-Dienst …'
    Start-Process -FilePath $script:OllamaExe -ArgumentList @('serve') -WindowStyle Hidden | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
      Start-Sleep -Seconds 2
      if (Test-OllamaApi) { $ready = $true; break }
    }
    if (!$ready) { Fail 'Ollama antwortet nicht unter http://127.0.0.1:11434. Details stehen im Setup-Log.' }
  }
  $versionInfo = Get-OllamaApiJson 'http://127.0.0.1:11434/api/version' 8000
  Write-Info ("Lokaler Ollama-Dienst bereit (Version {0})." -f $versionInfo.version)
}


function Enable-OllamaLocalOnly {
  $configDirectory = Join-Path $env:USERPROFILE '.ollama'
  $configFile = Join-Path $configDirectory 'server.json'
  New-Item -ItemType Directory -Force -Path $configDirectory | Out-Null

  $config = $null
  if (Test-Path -LiteralPath $configFile -PathType Leaf) {
    try {
      $config = Get-Content -LiteralPath $configFile -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
      Write-Warn 'server.json konnte nicht als JSON gelesen werden. Die vorhandene Datei bleibt unverändert; OLLAMA_NO_CLOUD=1 gilt weiterhin für den von Tasse AI gestarteten Dienst.'
      return $false
    }
    if ($null -eq $config -or $config -is [array] -or $config -is [string]) {
      Write-Warn 'server.json hat ein unerwartetes Format und bleibt unverändert.'
      return $false
    }
  } else {
    $config = [pscustomobject]@{}
  }

  $alreadyDisabled = $false
  if ($config.PSObject.Properties.Name -contains 'disable_ollama_cloud') {
    $alreadyDisabled = ($config.disable_ollama_cloud -eq $true)
  }
  if ($alreadyDisabled) { return $false }

  if ($config.PSObject.Properties.Name -contains 'disable_ollama_cloud') {
    $config.disable_ollama_cloud = $true
  } else {
    Add-Member -InputObject $config -MemberType NoteProperty -Name 'disable_ollama_cloud' -Value $true
  }

  $temporaryConfig = "$configFile.tasse-tmp"
  $jsonText = ConvertTo-Json -InputObject $config -Depth 20
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($temporaryConfig, $jsonText, $utf8NoBom)
  Move-Item -LiteralPath $temporaryConfig -Destination $configFile -Force
  Write-Info 'Ollama ist auf Local-only gestellt (Cloud-Funktionen deaktiviert).'
  return $true
}

function Get-LatestStableOllama {
  try {
    $release = Invoke-RestMethod -Uri $OllamaStableApi -Headers @{ 'User-Agent' = 'TasseAI-Setup'; 'Accept' = 'application/vnd.github+json' } -TimeoutSec 15
    if ($release.prerelease -eq $true -or !$release.tag_name) { return $null }
    $asset = @($release.assets) | Where-Object { $_.name -eq 'OllamaSetup.exe' } | Select-Object -First 1
    $url = if ($asset) { $asset.browser_download_url } else { $OllamaOfficialDownload }
    return [pscustomobject]@{ Version = ([string]$release.tag_name -replace '^v', ''); Url = $url; Tag = [string]$release.tag_name }
  } catch {
    Write-Warn 'Die aktuelle stabile Ollama-Version konnte nicht über GitHub abgefragt werden. Der offizielle stabile Download-Link wird als Fallback verwendet.'
    return $null
  }
}

function Install-OrUpdateOllama {
  $currentExe = Find-Ollama
  $currentVersion = Get-OllamaVersion $currentExe
  $currentVersionParsed = ConvertTo-OllamaNumericVersion $currentVersion
  $latest = Get-LatestStableOllama
  $latestVersionParsed = if ($latest) { ConvertTo-OllamaNumericVersion ([string]$latest.Version) } else { $null }
  $needsInstall = !$currentExe

  if ($currentExe) {
    if (!$currentVersionParsed) {
      # Never reinstall an existing working application just because a version
      # string could not be parsed by this setup script.
      Write-Warn 'Die installierte Ollama-Version konnte nicht sicher gelesen werden. Die vorhandene Installation wird weiterverwendet; es erfolgt keine unnötige Neuinstallation.'
      $needsInstall = $false
    } elseif ($latestVersionParsed -and $latestVersionParsed -gt $currentVersionParsed) {
      $needsInstall = $true
      Write-Info ("Ollama {0} ist älter als die stabile Version {1}; das Update wird automatisch ausgeführt." -f $currentVersion, $latest.Version)
    } else {
      # Equal/newer, malformed latest data, or GitHub unavailable: keep local.
      $needsInstall = $false
    }
  }

  if (!$needsInstall) {
    $displayVersion = if ($currentVersion) { $currentVersion } else { 'vorhanden, Version nicht lesbar' }
    Write-Step ("Ollama ist bereits installiert ({0}); vorhandene Installation wird verwendet." -f $displayVersion)
    $script:OllamaExe = $currentExe
    return
  }

  Write-Step 'Installiere bzw. aktualisiere Ollama auf die aktuelle stabile Windows-Version …'
  $installer = Join-Path $DownloadsRoot 'OllamaSetup.exe'
  $downloadUrl = if ($latest -and $latest.Url) { $latest.Url } else { $OllamaOfficialDownload }
  Invoke-TasseDownload -Uri $downloadUrl -Destination $installer -Label 'Ollama-Installer' -TimeoutSec 900
  if (!(Test-Path -LiteralPath $installer) -or (Get-Item -LiteralPath $installer).Length -lt 10MB) {
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
    Fail 'Der Ollama-Installer wurde unvollständig heruntergeladen.'
  }
  $signature = Get-AuthenticodeSignature -FilePath $installer
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Ollama') {
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
    Fail 'Der Ollama-Installer hat keine gültige Ollama-Signatur. Aus Sicherheitsgründen wurde er nicht ausgeführt. Bitte nutze https://ollama.com/download/windows.'
  }
  Write-Info ("Signatur geprüft: {0}" -f $signature.SignerCertificate.Subject)

  Stop-OllamaProcesses
  $process = Start-Process -FilePath $installer -ArgumentList @('/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES') -Wait -PassThru
  if ($process.ExitCode -ne 0) { Fail "Ollama-Installer ist mit Exit-Code $($process.ExitCode) fehlgeschlagen." }
  Start-Sleep -Seconds 2
  $script:OllamaExe = Find-Ollama
  if (!$script:OllamaExe) { Fail 'Ollama wurde installiert, aber ollama.exe ist nicht auffindbar. Bitte einmal Windows ab- und wieder anmelden oder die offizielle Installation prüfen.' }
  $installedVersion = Get-OllamaVersion $script:OllamaExe
  $displayInstalledVersion = if ($installedVersion) { $installedVersion } else { 'Versionsnummer nicht lesbar' }
  Write-Info ("Ollama bereit: {0}" -f $displayInstalledVersion)
}

# Registry SSH keys are not rotated for public model downloads. The 401 from
# /api/me is a separate account/status endpoint and is not proof of a pull failure.

function Get-InstalledModelNames {
  try {
    $tags = Get-OllamaApiJson 'http://127.0.0.1:11434/api/tags' 12000
    return @($tags.models | ForEach-Object { [string]$_.name })
  } catch { return @() }
}

function Download-QwenGGUF {
  New-Item -ItemType Directory -Force -Path $ModelRoot | Out-Null
  $modelPath = Join-Path $ModelRoot $ModelFileName
  $partialPath = "$modelPath.partial"

  if (Test-Path -LiteralPath $modelPath -PathType Leaf) {
    Write-Info 'Prüfe vorhandene GGUF-Datei anhand der SHA256-Prüfsumme …'
    $existingHash = (Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($existingHash -eq $ModelSha256) {
      Write-Info 'Die lokale GGUF-Datei ist bereits vollständig und unverändert vorhanden.'
      return $modelPath
    }
    Write-Warn 'Vorhandene GGUF-Datei hat eine falsche Prüfsumme und wird erneut heruntergeladen.'
    Remove-Item -LiteralPath $modelPath -Force
  }

  $existingBytes = 0L
  if (Test-Path -LiteralPath $partialPath -PathType Leaf) {
    $existingBytes = (Get-Item -LiteralPath $partialPath).Length
    if ($existingBytes -gt 0) { Write-Info ("Setze unterbrochenen Download bei {0:N0} MB fort …" -f ($existingBytes / 1MB)) }
    if ($existingBytes -gt 1000000000) {
      Write-Info 'Prüfe, ob der unterbrochene Download bereits vollständig ist …'
      $partialHash = (Get-FileHash -LiteralPath $partialPath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($partialHash -eq $ModelSha256) {
        Move-Item -LiteralPath $partialPath -Destination $modelPath -Force
        Write-Info 'Der vorherige Download war bereits vollständig und wurde wiederverwendet.'
        return $modelPath
      }
    }
  }

  Write-Step 'Lade das offizielle Qwen3-4B-GGUF-Modell von Hugging Face …'
  Write-Info 'Quelle: Qwen/Qwen3-4B-GGUF · Q4_K_M · ungefähr 2,5 GB.'
  $request = [System.Net.HttpWebRequest]::Create($ModelUrl)
  $request.Method = 'GET'
  $request.UserAgent = "TasseAI-Setup/$SetupVersion"
  $request.AllowAutoRedirect = $true
  $request.Timeout = 600000
  $request.ReadWriteTimeout = 600000
  $request.KeepAlive = $true
  if ($existingBytes -gt 0) { $request.AddRange([long]$existingBytes) }

  $response = $null
  $inputStream = $null
  $outputStream = $null
  try {
    $response = $request.GetResponse()
    $statusCode = [int]$response.StatusCode
    if ($statusCode -ne 200 -and $statusCode -ne 206) {
      Fail ("Hugging-Face-Download antwortet mit HTTP {0}." -f $statusCode)
    }

    $append = ($statusCode -eq 206 -and $existingBytes -gt 0)
    if ($append) {
      $contentRange = [string]$response.Headers['Content-Range']
      if ($contentRange -and $contentRange -notmatch ('^bytes ' + [regex]::Escape([string]$existingBytes) + '-')) {
        Fail 'Der Downloadserver hat einen unerwarteten Range-Bereich zurückgegeben. Die Teil-Datei wird beim nächsten Start neu begonnen.'
      }
    }
    if ($existingBytes -gt 0 -and !$append) {
      Write-Warn 'Der Downloadserver unterstützt die Fortsetzung nicht; der Download beginnt erneut.'
    }
    $startBytes = if ($append) { $existingBytes } else { 0L }
    $totalBytes = if ($response.ContentLength -gt 0) { $startBytes + [long]$response.ContentLength } else { 0L }
    $mode = if ($append) { [System.IO.FileMode]::Append } else { [System.IO.FileMode]::Create }
    $inputStream = $response.GetResponseStream()
    $outputStream = [System.IO.File]::Open($partialPath, $mode, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    $buffer = New-Object byte[] (1024 * 1024)
    $downloaded = $startBytes
    $lastPercent = -1
    $lastUpdate = [DateTime]::UtcNow
    while (($read = $inputStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $outputStream.Write($buffer, 0, $read)
      $downloaded += $read
      if ($totalBytes -gt 0) {
        $percent = [int][Math]::Min(100, [Math]::Floor(($downloaded / [double]$totalBytes) * 100))
        if ($percent -ne $lastPercent -and ($percent -ge $lastPercent + 1)) {
          Write-Progress -Id 2 -Activity 'TASSE AI  /  Qwen3 Local Model' -Status ("{0}% · {1:N0} / {2:N0} MB" -f $percent, ($downloaded / 1MB), ($totalBytes / 1MB)) -PercentComplete $percent
          $lastPercent = $percent
        }
      } elseif (([DateTime]::UtcNow - $lastUpdate).TotalSeconds -ge 5) {
        Write-Progress -Id 2 -Activity 'TASSE AI  /  Qwen3 Local Model' -Status ("{0:N0} MB empfangen" -f ($downloaded / 1MB)) -PercentComplete 0
        $lastUpdate = [DateTime]::UtcNow
      }
    }
    $outputStream.Flush()
  } catch [System.Net.WebException] {
    $detail = $_.Exception.Message
    $status = 0
    if ($_.Exception.Response) {
      try { $status = [int]$_.Exception.Response.StatusCode; $detail += ' (HTTP ' + $status + ')' } catch { }
      try { $_.Exception.Response.Close() } catch { }
    }
    if ($status -eq 416) {
      Remove-Item -LiteralPath $partialPath -Force -ErrorAction SilentlyContinue
      Fail 'Der Fortsetzungsbereich wurde vom Downloadserver abgelehnt. Die beschädigte Teil-Datei wurde entfernt; starte das Setup erneut.'
    }
    Fail ("Der GGUF-Download ist fehlgeschlagen: {0}. Ein begonnener Download bleibt für den nächsten Start erhalten." -f $detail)
  } finally {
    Write-Progress -Id 2 -Activity 'TASSE AI  /  Qwen3 Local Model' -Completed
    if ($outputStream) { $outputStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($response) { $response.Dispose() }
  }

  if (!(Test-Path -LiteralPath $partialPath -PathType Leaf)) { Fail 'Die GGUF-Datei wurde nicht erstellt.' }
  $actualBytes = (Get-Item -LiteralPath $partialPath).Length
  if ($actualBytes -lt 1000000000) { Fail ("Der GGUF-Download ist unvollständig ({0:N0} Bytes). Beim nächsten Start kann er fortgesetzt werden." -f $actualBytes) }
  Write-Info 'Prüfe die SHA256-Prüfsumme des Modells …'
  $actualHash = (Get-FileHash -LiteralPath $partialPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $ModelSha256) {
    Remove-Item -LiteralPath $partialPath -Force -ErrorAction SilentlyContinue
    Fail 'Die SHA256-Prüfsumme des GGUF-Modells stimmt nicht. Die beschädigte Datei wurde entfernt.'
  }
  Move-Item -LiteralPath $partialPath -Destination $modelPath -Force
  Write-Info ("Modell-Download geprüft: {0:N2} GB." -f ((Get-Item -LiteralPath $modelPath).Length / 1GB))
  return $modelPath
}

function Ensure-QwenModel {
  $installed = Get-InstalledModelNames
  if ($installed -contains $ModelName) {
    Write-Info ("{0} ist bereits lokal installiert." -f $ModelName)
    return
  }

  $modelPath = Download-QwenGGUF
  $modelfilePath = Join-Path $ModelRoot 'Modelfile.qwen3'
  $modelfileText = @"
FROM ./$ModelFileName
PARAMETER num_ctx 4096
PARAMETER temperature 0.6
PARAMETER top_p 0.92
PARAMETER repeat_penalty 1.05
PARAMETER num_predict 4096
"@
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($modelfilePath, $modelfileText.Trim() + "`n", $utf8NoBom)

  Write-Step 'Importiere Qwen3 lokal in Ollama …'
  Write-Info 'Dabei wird keine Ollama-Registry verwendet. Die GGUF-Quelldatei wird nach bestätigtem Import gelöscht, um Speicherplatz zu sparen.'
  $stdoutPath = Join-Path $LogsRoot 'ollama-create-qwen3.stdout.log'
  $stderrPath = Join-Path $LogsRoot 'ollama-create-qwen3.stderr.log'
  $createArguments = 'create {0} -f "{1}"' -f $ModelName, $modelfilePath
  $createProcess = Start-Process -FilePath $script:OllamaExe -ArgumentList $createArguments -WorkingDirectory $ModelRoot -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
  if ($createProcess.ExitCode -ne 0) {
    $errorText = ''
    if (Test-Path -LiteralPath $stderrPath) { $errorText = (Get-Content -LiteralPath $stderrPath -Tail 30 -ErrorAction SilentlyContinue) -join ' ' }
    Fail ("Ollama konnte das lokale GGUF nicht importieren (Exit-Code {0}). {1}" -f $createProcess.ExitCode, $errorText)
  }

  $installed = Get-InstalledModelNames
  if ($installed -notcontains $ModelName) {
    Fail ("Der Import wurde beendet, aber {0} erscheint nicht in der lokalen Modellliste." -f $ModelName)
  }
  Write-Info ("{0} wurde erfolgreich lokal importiert." -f $ModelName)
  # Ollama has copied the model into its own local model store. Remove the
  # downloaded source GGUF only after the installed tag has been verified.
  if (Test-Path -LiteralPath $modelPath -PathType Leaf) {
    Remove-Item -LiteralPath $modelPath -Force
    Write-Info 'Die heruntergeladene GGUF-Quelldatei wurde nach erfolgreichem Import gelöscht, um Speicherplatz zu sparen.'
  }
}

try {
  Write-TasseHeader
  Write-Info ("Setup-Protokoll: {0}" -f $LogFile)
  Write-Info 'Sicherheit: offizielle Quellen, Signatur-/SHA-256-Prüfungen und lokale Modellablage.'

  if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { Fail 'Dieses Setup ist nur für Windows vorgesehen.' }
  if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { Fail 'Dieses Paket erwartet Windows x64. Die erkannte Architektur ist nicht AMD64.' }
  if (!(Test-Path (Join-Path $ProjectRoot 'package.json'))) { Fail 'package.json fehlt. Bitte die vollständige Tasse-AI-ZIP entpacken und Start-TasseAI.cmd aus dem Hauptordner starten.' }

  $modelDrive = [IO.Path]::GetPathRoot($ModelRoot).TrimEnd('\').TrimEnd(':')
  $driveInfo = Get-PSDrive -Name $modelDrive -ErrorAction SilentlyContinue
  if ($driveInfo -and $driveInfo.Free -lt 10GB) {
    Fail 'Auf dem Laufwerk mit dem lokalen Modellordner sind weniger als 10 GB frei. Für Download, Modellimport und App-Abhängigkeiten wird mehr Speicher benötigt.'
  }

  Write-Step 'Prüfe Node.js …'
  $NodeExe = Join-Path $NodeHome 'node.exe'
  $NpmCmd = Join-Path $NodeHome 'npm.cmd'
  $nodeReady = $false
  if ((Test-Path $NodeExe) -and (Test-Path $NpmCmd)) {
    $foundNode = (& $NodeExe --version 2>&1 | Out-String).Trim()
    if ($foundNode -eq $NodeVersion) { $nodeReady = $true }
  }
  if (!$nodeReady) {
    Write-Step "Lade offizielles Node.js $NodeVersion (LTS) …"
    $zipPath = Join-Path $DownloadsRoot $NodeZipName
    $checksPath = Join-Path $DownloadsRoot 'SHASUMS256.txt'
    Invoke-TasseDownload -Uri $NodeZipUrl -Destination $zipPath -Label 'Node.js Runtime' -TimeoutSec 900
    Invoke-TasseDownload -Uri $NodeChecksumsUrl -Destination $checksPath -Label 'Node.js SHA-256-Liste' -TimeoutSec 120
    $matchLine = Get-Content -LiteralPath $checksPath | Where-Object { $_ -match "\s+$([regex]::Escape($NodeZipName))$" } | Select-Object -First 1
    if (!$matchLine) { Fail 'Node.js-Prüfsumme wurde nicht gefunden. Download wurde nicht installiert.' }
    $expectedHash = (($matchLine -split '\s+')[0]).ToLowerInvariant()
    $actualHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) { Fail 'Node.js-SHA256 stimmt nicht. Installation aus Sicherheitsgründen abgebrochen.' }
    if (Test-Path -LiteralPath $NodeHome) { Remove-Item -LiteralPath $NodeHome -Recurse -Force }
    Expand-Archive -LiteralPath $zipPath -DestinationPath $ToolsRoot -Force
    Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue
    if (!(Test-Path $NodeExe) -or !(Test-Path $NpmCmd)) { Fail 'Node.js wurde nicht vollständig entpackt.' }
  }
  $env:PATH = "$NodeHome;$env:PATH"
  Write-Info ("Node {0} und npm {1} bereit." -f (& $NodeExe --version), (& $NpmCmd --version))

  Write-Step 'Prüfe Ollama und den lokalen Modell-Download …'
  Install-OrUpdateOllama
  $env:OLLAMA_HOST = '127.0.0.1:11434'
  $env:OLLAMA_NO_CLOUD = '1'
  $proxyEntries = @()
  if ($env:NO_PROXY) { $proxyEntries += ($env:NO_PROXY -split ',') }
  $proxyEntries += @('127.0.0.1', 'localhost')
  $env:NO_PROXY = (($proxyEntries | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique) -join ',')
  $env:no_proxy = $env:NO_PROXY
  if ($env:HTTP_PROXY -and !$env:HTTPS_PROXY) { Write-Warn 'HTTP_PROXY ist gesetzt, HTTPS_PROXY nicht. Die Proxy-Einstellungen wurden nicht verändert; dies kann Modell-Downloads beeinflussen.' }
  if (Enable-OllamaLocalOnly) { Stop-OllamaProcesses }
  Start-OllamaServer

  # Import the official Qwen GGUF from Hugging Face instead of using Ollama's
  # registry pull. This avoids the registry-specific 401 behavior seen on this PC.
  Ensure-QwenModel

  Write-Step 'Richte Clip Studio automatisch ein (FFmpeg, FFprobe, Whisper) …'
  $ClipToolsScript = Join-Path $PSScriptRoot 'Ensure-ClipTools.ps1'
  if (!(Test-Path -LiteralPath $ClipToolsScript -PathType Leaf)) { Fail 'Ensure-ClipTools.ps1 fehlt. Bitte die vollständige Tasse-AI-Version erneut entpacken.' }
  & $ClipToolsScript

  Write-Step 'Prüfe Tasse-AI-Abhängigkeiten …'
  Push-Location $ProjectRoot
  try {
    $packageHash = (Get-FileHash -LiteralPath (Join-Path $ProjectRoot 'package.json') -Algorithm SHA256).Hash.ToLowerInvariant()
    $dependencyMarker = Join-Path $ProjectRoot 'node_modules\.tasse-install-meta.json'
    $dependenciesReady = $false
    $requiredDependencyPaths = @(
      'node_modules\electron\package.json',
      'node_modules\vite\package.json',
      'node_modules\react\package.json',
      'node_modules\react-dom\package.json',
      'node_modules\@vitejs\plugin-react\package.json',
      'node_modules\@monaco-editor\react\package.json',
      'node_modules\monaco-editor\package.json'
    )
    $requiredDependenciesPresent = $true
    foreach ($relativeDependencyPath in $requiredDependencyPaths) {
      if (!(Test-Path -LiteralPath (Join-Path $ProjectRoot $relativeDependencyPath))) { $requiredDependenciesPresent = $false; break }
    }
    if ((Test-Path -LiteralPath $dependencyMarker) -and $requiredDependenciesPresent) {
      try {
        $marker = Get-Content -LiteralPath $dependencyMarker -Raw -Encoding UTF8 | ConvertFrom-Json
        $dependenciesReady = ($marker.packageHash -eq $packageHash)
      } catch { $dependenciesReady = $false }
    }

    if (!$dependenciesReady) {
      Write-Step 'Installiere bzw. repariere Tasse-AI-Abhängigkeiten …'
      # npm install reconciles an older package-lock.json from a previous Tasse AI folder
      # with this exact package.json. npm ci would reject a stale lock and stop setup.
      & $NpmCmd install --no-audit --no-fund --fetch-retries=5 --fetch-timeout=900000
      if ($LASTEXITCODE -ne 0) { Fail "npm-Abhängigkeitsinstallation fehlgeschlagen (Exit-Code $LASTEXITCODE). Details stehen im Setup-Log." }
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dependencyMarker) | Out-Null
      [System.IO.File]::WriteAllText($dependencyMarker, (ConvertTo-Json @{ packageHash = $packageHash; installedAt = (Get-Date).ToString('o') }), (New-Object System.Text.UTF8Encoding($false)))
    } else {
      Write-Info 'npm-Abhängigkeiten sind bereits passend installiert; Download wird übersprungen.'
    }

    Write-Step 'Lade und prüfe die Electron-Desktop-Engine separat …'
    Write-Info 'Electron wird vor dem App-Start vorbereitet. So bleibt der erste Fensterstart nicht bei „Downloading Electron binary…“ hängen.'
    & $NodeExe (Join-Path $ProjectRoot 'scripts\ensure-electron.mjs')
    if ($LASTEXITCODE -ne 0) { Fail "Electron-Binärdatei konnte nicht vorbereitet werden (Exit-Code $LASTEXITCODE). Siehe %LOCALAPPDATA%\TasseAI\logs\electron-install.log." }

    Write-Step 'Führe die eingebauten Sicherheitstests aus …'
    $TestsLog = Join-Path $LogsRoot ("tests-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Write-Info ("Vollständige Testausgabe: {0}" -f $TestsLog)
    $TestOutput = & $NpmCmd test 2>&1
    $TestExitCode = $LASTEXITCODE
    $TestText = (@($TestOutput | ForEach-Object { [string]$_ }) -join [Environment]::NewLine)
    [System.IO.File]::WriteAllText(
      $TestsLog,
      ($TestText + [Environment]::NewLine),
      (New-Object System.Text.UTF8Encoding($false))
    )
    $TestOutput | ForEach-Object { Write-Host ([string]$_) }
    if ($TestExitCode -ne 0) {
      Write-Warn ("Die Tests sind mit Exit-Code {0} fehlgeschlagen. Die letzten 80 Zeilen folgen:" -f $TestExitCode)
      Get-Content -LiteralPath $TestsLog -Encoding UTF8 -Tail 80 | ForEach-Object { Write-Host $_ -ForegroundColor Yellow }
      Fail ("Tasse-AI-Tests fehlgeschlagen (Exit-Code {0}). Vollständiges Testprotokoll: {1}" -f $TestExitCode, $TestsLog)
    }

    Write-Step 'Erstelle den Produktionsbuild …'
    & $NpmCmd run build
    if ($LASTEXITCODE -ne 0) { Fail 'Der Vite-Produktionsbuild ist fehlgeschlagen. Die App wurde nicht gestartet.' }
    if (!(Test-Path -LiteralPath (Join-Path $ProjectRoot 'dist\index.html'))) { Fail 'Der Produktionsbuild hat dist\index.html nicht erstellt.' }

    Write-Step 'Starte Tasse AI im kompatiblen Windows-Render-Modus …'
    Write-Info 'Die App verwendet standardmäßig Software-Rendering, um schwarze Electron-Fenster auf Windows-Grafiktreibern zu vermeiden. Ollama kann CUDA weiterhin nutzen.'
    & $NpmCmd start
    if ($LASTEXITCODE -ne 0) { Fail "Tasse AI wurde mit Exit-Code $LASTEXITCODE beendet. Electron-Protokoll: %APPDATA%\TasseAI\logs\electron-main.log" }
  } finally { Pop-Location }
}
catch {
  Write-Host ''
  Write-Host '  ╔══════════════════════════════════════════════════════════════════════╗' -ForegroundColor Red
  Write-Host '  ║  SETUP NICHT ABGESCHLOSSEN                                           ║' -ForegroundColor Red
  Write-Host '  ╚══════════════════════════════════════════════════════════════════════╝' -ForegroundColor Red
  Write-Host ('     ' + $_.Exception.Message) -ForegroundColor Yellow
  Write-Host ("     Logdatei: {0}" -f $LogFile) -ForegroundColor Gray
  try { Stop-Transcript | Out-Null } catch { }
  try { Add-Content -LiteralPath $LogFile -Value ("`nFATAL: " + $_.Exception.ToString()) -Encoding UTF8 } catch { }
  exit 1
}
finally {
  try { Stop-Transcript | Out-Null } catch { }
}
exit 0

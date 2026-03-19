param(
  [switch] $Force
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Ensure-Directory {
  param([Parameter(Mandatory = $true)][string] $Path)

  if (-not (Test-Path $Path)) {
    New-Item -ItemType Directory -Path $Path | Out-Null
  }
}

function Download-File {
  param(
    [Parameter(Mandatory = $true)][string] $Uri,
    [Parameter(Mandatory = $true)][string] $OutFile
  )

  Write-Host "Downloading $Uri"
  Invoke-WebRequest -Uri $Uri -OutFile $OutFile -UseBasicParsing
}

function Expand-ZipToDirectory {
  param(
    [Parameter(Mandatory = $true)][string] $ZipPath,
    [Parameter(Mandatory = $true)][string] $Destination
  )

  if (Test-Path $Destination) {
    Remove-Item -Recurse -Force $Destination
  }

  Ensure-Directory -Path $Destination
  Expand-Archive -Path $ZipPath -DestinationPath $Destination -Force
}

function Test-RequiredFiles {
  param(
    [Parameter(Mandatory = $true)][string] $Directory,
    [Parameter(Mandatory = $true)][string[]] $Files
  )

  foreach ($file in $Files) {
    if (-not (Test-Path (Join-Path $Directory $file))) {
      return $false
    }
  }

  return $true
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$toolsRoot = Join-Path $repoRoot "src-tauri\target\.tauri"
$downloadRoot = Join-Path $toolsRoot "downloads"
$wixRoot = Join-Path $toolsRoot "WixTools314"
$wixZip = Join-Path $downloadRoot "wix314-binaries.zip"

$wixUrl = "https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip"
$wixFiles = @(
  "candle.exe",
  "candle.exe.config",
  "darice.cub",
  "light.exe",
  "light.exe.config",
  "wconsole.dll",
  "winterop.dll",
  "wix.dll",
  "WixUIExtension.dll",
  "WixUtilExtension.dll"
)

Ensure-Directory -Path $toolsRoot
Ensure-Directory -Path $downloadRoot

$hasValidWix = (Test-Path $wixRoot) -and (Test-RequiredFiles -Directory $wixRoot -Files $wixFiles)

if ($Force -or -not $hasValidWix) {
  Download-File -Uri $wixUrl -OutFile $wixZip
  Expand-ZipToDirectory -ZipPath $wixZip -Destination $wixRoot
} else {
  Write-Host "WiX toolset already present at $wixRoot"
}

if (-not (Test-RequiredFiles -Directory $wixRoot -Files $wixFiles)) {
  throw "WiX toolset is still incomplete at $wixRoot"
}

Write-Host "Windows bundling tools are ready:"
Write-Host " - WiX: $wixRoot"

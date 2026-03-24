param(
  [string] $OutputJson = "docs\performance-sample.latest.json",
  [string] $OutputMarkdown = "docs\performance-sample.latest.md",
  [switch] $SkipBuildWeb,
  [switch] $SkipRustCheck,
  [switch] $SkipSchedulerTests,
  [switch] $SkipContractTests
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-MeasuredCommand {
  param(
    [Parameter(Mandatory = $true)]
    [string] $Name,
    [Parameter(Mandatory = $true)]
    [string[]] $Command
  )

  Write-Host ""
  Write-Host "==> Measuring $Name"
  Write-Host ("    " + ($Command -join " "))

  $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
  $commandName = $Command[0]
  if ($Command.Count -gt 1) {
    & $commandName @($Command[1..($Command.Count - 1)]) | Out-Host
  } else {
    & $commandName | Out-Host
  }
  $stopwatch.Stop()

  if ($LASTEXITCODE -ne 0) {
    throw "$Name failed with exit code $LASTEXITCODE"
  }

  [pscustomobject]@{
    name = $Name
    command = ($Command -join " ")
    durationMs = [int64]$stopwatch.ElapsedMilliseconds
    durationSeconds = [Math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
  }
}

function Ensure-ParentDirectory {
  param([Parameter(Mandatory = $true)][string] $Path)

  $parent = Split-Path -Parent $Path
  if ($parent -and -not (Test-Path $parent)) {
    New-Item -ItemType Directory -Path $parent | Out-Null
  }
}

function Write-MarkdownReport {
  param(
    [Parameter(Mandatory = $true)]
    [string] $Path,
    [Parameter(Mandatory = $true)]
    [object[]] $Results
  )

  $lines = @(
    "# MShellX Performance Sample"
    ""
    "Generated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')"
    "Host: $env:COMPUTERNAME"
    ""
    "| Check | Command | Duration (s) |"
    "| --- | --- | ---: |"
  )

  foreach ($result in $Results) {
    $lines += "| $($result.name) | ``$($result.command)`` | $($result.durationSeconds) |"
  }

  $lines += ""
  $lines += "## Notes"
  $lines += ""
  $lines += "- This is a local sample, not a hard threshold."
  $lines += "- Compare against future runs on the same machine first."

  Set-Content -Path $Path -Value $lines -Encoding UTF8
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$jsonPath = Join-Path $repoRoot $OutputJson
$markdownPath = Join-Path $repoRoot $OutputMarkdown

Push-Location $repoRoot
try {
  $results = @()

  if (-not $SkipBuildWeb) {
    $results += Invoke-MeasuredCommand -Name "build-web" -Command @("pnpm", "build:web")
  }

  if (-not $SkipRustCheck) {
    $results += Invoke-MeasuredCommand -Name "cargo-check" -Command @("cargo", "check", "--manifest-path", "src-tauri/Cargo.toml")
  }

  if (-not $SkipSchedulerTests) {
    $results += Invoke-MeasuredCommand -Name "scheduler-tests" -Command @("pnpm", "test:rust:scheduler")
  }

  if (-not $SkipContractTests) {
    $results += Invoke-MeasuredCommand -Name "contract-tests" -Command @("pnpm", "test:rust:contracts")
  }

  Ensure-ParentDirectory -Path $jsonPath
  Ensure-ParentDirectory -Path $markdownPath

  $payload = [pscustomobject]@{
    generatedAt = (Get-Date).ToString("o")
    host = $env:COMPUTERNAME
    results = $results
  }

  $payload | ConvertTo-Json -Depth 5 | Set-Content -Path $jsonPath -Encoding UTF8
  Write-MarkdownReport -Path $markdownPath -Results $results

  Write-Host ""
  Write-Host "Performance sample written:"
  Write-Host " - $jsonPath"
  Write-Host " - $markdownPath"
} finally {
  Pop-Location
}

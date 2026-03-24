param(
  [ValidateSet("none", "nsis", "msi", "both")]
  [string] $Bundle = "none",
  [switch] $SkipPrepareTools,
  [switch] $SkipQuality,
  [switch] $CleanBundleOutput
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory = $true)]
    [string] $Title,
    [Parameter(Mandatory = $true)]
    [string[]] $Command
  )

  Write-Host ""
  Write-Host "==> $Title"
  Write-Host ("    " + ($Command -join " "))

  $commandName = $Command[0]
  if ($Command.Count -gt 1) {
    & $commandName @($Command[1..($Command.Count - 1)])
  } else {
    & $commandName
  }

  if ($LASTEXITCODE -ne 0) {
    throw "$Title failed with exit code $LASTEXITCODE"
  }
}

function Assert-CommandExists {
  param(
    [Parameter(Mandatory = $true)]
    [string] $CommandName
  )

  if (-not (Get-Command $CommandName -ErrorAction SilentlyContinue)) {
    throw "Required command not found: $CommandName"
  }
}

function Remove-BundleOutput {
  param(
    [Parameter(Mandatory = $true)]
    [string] $BundleRoot
  )

  if (Test-Path $BundleRoot) {
    Write-Host "Removing existing bundle output: $BundleRoot"
    Remove-Item -Recurse -Force $BundleRoot
  }
}

function Assert-ArtifactExists {
  param(
    [Parameter(Mandatory = $true)]
    [string] $Directory,
    [Parameter(Mandatory = $true)]
    [string] $Filter,
    [Parameter(Mandatory = $true)]
    [string] $Label
  )

  $files = @(
    Get-ChildItem -Path $Directory -Filter $Filter -File -ErrorAction SilentlyContinue
  )

  if ($files.Count -eq 0) {
    throw "Expected $Label artifact not found in $Directory"
  }

  foreach ($file in $files) {
    $sizeMb = [Math]::Round($file.Length / 1MB, 2)
    Write-Host ("  - {0} ({1} MB)" -f $file.FullName, $sizeMb)
  }

  return $files
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$bundleRoot = Join-Path $repoRoot "src-tauri\target\release\bundle"
$nsisRoot = Join-Path $bundleRoot "nsis"
$msiRoot = Join-Path $bundleRoot "msi"

Push-Location $repoRoot
try {
  Assert-CommandExists -CommandName "pnpm"
  Assert-CommandExists -CommandName "cargo"

  Write-Host "Windows release smoke"
  Write-Host ("  Bundle mode : {0}" -f $Bundle)
  Write-Host ("  Repo root   : {0}" -f $repoRoot)

  if ($CleanBundleOutput) {
    Remove-BundleOutput -BundleRoot $bundleRoot
  }

  if (-not $SkipPrepareTools -and $Bundle -ne "none") {
    Invoke-CheckedCommand -Title "Prepare Windows bundling tools" -Command @(
      "pnpm", "prepare:windows-tools"
    )
  }

  if (-not $SkipQuality) {
    Invoke-CheckedCommand -Title "Run repository quality gates" -Command @(
      "pnpm", "check:quality"
    )
  }

  switch ($Bundle) {
    "nsis" {
      Invoke-CheckedCommand -Title "Build NSIS bundle" -Command @(
        "pnpm", "bundle:windows:nsis"
      )
      Write-Host ""
      Write-Host "NSIS artifacts:"
      Assert-ArtifactExists -Directory $nsisRoot -Filter "*.exe" -Label "NSIS"
    }
    "msi" {
      Invoke-CheckedCommand -Title "Build MSI bundle" -Command @(
        "pnpm", "bundle:windows:msi"
      )
      Write-Host ""
      Write-Host "MSI artifacts:"
      Assert-ArtifactExists -Directory $msiRoot -Filter "*.msi" -Label "MSI"
    }
    "both" {
      Invoke-CheckedCommand -Title "Build Windows bundles" -Command @(
        "pnpm", "bundle:windows"
      )
      Write-Host ""
      Write-Host "NSIS artifacts:"
      Assert-ArtifactExists -Directory $nsisRoot -Filter "*.exe" -Label "NSIS"
      Write-Host ""
      Write-Host "MSI artifacts:"
      Assert-ArtifactExists -Directory $msiRoot -Filter "*.msi" -Label "MSI"
    }
    default {
      Write-Host ""
      Write-Host "Bundle step skipped (preflight mode)."
    }
  }

  Write-Host ""
  Write-Host "Windows release smoke completed successfully."
} finally {
  Pop-Location
}

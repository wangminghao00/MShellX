param(
  [string]$ExecutablePath = "src-tauri\target\release\mshellx.exe",
  [int]$WarmupSeconds = 10
)

$ErrorActionPreference = "Stop"

$resolvedExe = $null
try {
  $resolvedExe = Resolve-Path $ExecutablePath -ErrorAction Stop
}
catch {
  Write-Error "Executable not found: $ExecutablePath"
  exit 1
}

Write-Host "Launching: $($resolvedExe.Path)"
$process = Start-Process -FilePath $resolvedExe.Path -PassThru

try {
  Start-Sleep -Seconds $WarmupSeconds

  $sample = Get-Process -Id $process.Id -ErrorAction Stop |
    Select-Object ProcessName, Id,
      @{ Name = "WorkingSetMiB"; Expression = { [math]::Round($_.WorkingSet64 / 1MB, 2) } },
      @{ Name = "PrivateMemoryMiB"; Expression = { [math]::Round($_.PrivateMemorySize64 / 1MB, 2) } },
      @{ Name = "PagedMemoryMiB"; Expression = { [math]::Round($_.PagedMemorySize64 / 1MB, 2) } }

  Write-Host ""
  Write-Host "Sample taken after $WarmupSeconds second(s):"
  $sample | Format-List
  Write-Host ""
  Write-Host "Measurement note:"
  Write-Host "- Use release builds for product-level memory comparisons."
  Write-Host "- Dev-mode numbers are only suitable for relative debugging."
}
finally {
  if ($process -and -not $process.HasExited) {
    Stop-Process -Id $process.Id -Force
  }
}

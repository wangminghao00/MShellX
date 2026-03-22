$ErrorActionPreference = "Stop"

$candidates = @(
  @{ Name = "node"; Paths = @("node.exe", "C:\Program Files\nodejs\node.exe") },
  @{ Name = "npm"; Paths = @("npm.cmd", "C:\Program Files\nodejs\npm.cmd") },
  @{ Name = "pnpm"; Paths = @("pnpm.cmd", "$env:APPDATA\npm\pnpm.cmd", "C:\Program Files\nodejs\pnpm.cmd") }
)

$results = foreach ($tool in $candidates) {
  $resolved = $null
  foreach ($path in $tool.Paths) {
    if ([string]::IsNullOrWhiteSpace($path)) {
      continue
    }

    if ($path -like "*\*") {
      if (Test-Path $path) {
        $resolved = (Resolve-Path $path).Path
        break
      }
      continue
    }

    $command = Get-Command $path -ErrorAction SilentlyContinue
    if ($command) {
      $resolved = $command.Source
      break
    }
  }

  [pscustomobject]@{
    Tool = $tool.Name
    Path = $resolved
    Found = [bool]$resolved
  }
}

$results | Format-Table -AutoSize

$missing = $results | Where-Object { -not $_.Found }
if ($missing.Count -eq 0) {
  Write-Host ""
  Write-Host "Frontend toolchain is ready."
  exit 0
}

Write-Host ""
Write-Warning ("Missing tools: " + (($missing | ForEach-Object Tool) -join ", "))
Write-Host "Install Node.js and pnpm, or add their paths to PATH before running frontend checks."
exit 1

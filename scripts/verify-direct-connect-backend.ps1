Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repoRoot

function Invoke-Step {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Title,
        [Parameter(Mandatory = $true)]
        [scriptblock]$Action
    )
    Write-Host ""
    Write-Host "==> $Title"
    & $Action
}

Invoke-Step -Title "Rust compile check" -Action {
    cargo check --manifest-path src-tauri/Cargo.toml
}

Invoke-Step -Title "Window identity tests" -Action {
    cargo test --manifest-path src-tauri/Cargo.toml window_registry_
}

Invoke-Step -Title "Window title tests" -Action {
    cargo test --manifest-path src-tauri/Cargo.toml workspace_window_title_
    cargo test --manifest-path src-tauri/Cargo.toml desktop_window_title_
}

Invoke-Step -Title "Scheduler regression tests" -Action {
    cargo test --manifest-path src-tauri/Cargo.toml scheduler_
}

Invoke-Step -Title "Contract regression tests" -Action {
    cargo test --manifest-path src-tauri/Cargo.toml contract_
}

Write-Host ""
Write-Host "[done] Direct-connect backend verification passed."

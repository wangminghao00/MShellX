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

function Assert-FileExists {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path
    )
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Required file missing: $Path"
    }
    Write-Host "[ok] file exists: $Path"
}

function Assert-Contains {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        [string]$Pattern,
        [Parameter(Mandatory = $true)]
        [string]$Label
    )
    $output = & rg -n --fixed-strings $Pattern $Path 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        if ($exitCode -eq 1) {
            throw "Missing expected pattern ($Label): $Pattern in $Path"
        }
        Write-Host $output
        throw "rg execution failed while checking: $Label"
    }
    Write-Host "[ok] $Label"
}

function Assert-NotContains {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Path,
        [Parameter(Mandatory = $true)]
        [string]$Pattern,
        [Parameter(Mandatory = $true)]
        [string]$Label
    )
    $output = & rg -n --fixed-strings $Pattern $Path 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -eq 0) {
        Write-Host $output
        throw "Forbidden pattern found ($Label): $Pattern in $Path"
    }
    if ($exitCode -gt 1) {
        Write-Host $output
        throw "rg execution failed while checking: $Label"
    }
    Write-Host "[ok] $Label"
}

Invoke-Step -Title "Check required route pages" -Action {
    Assert-FileExists "src/app/home/page.tsx"
    Assert-FileExists "src/app/connections/page.tsx"
    Assert-FileExists "src/app/workspace/page.tsx"
    Assert-FileExists "src/app/tasks/page.tsx"
    Assert-FileExists "src/app/scripts/page.tsx"
    Assert-FileExists "src/app/settings/system/page.tsx"
    Assert-FileExists "src/app/settings/terminal/page.tsx"
    Assert-FileExists "src/app/settings/theme/page.tsx"
    Assert-FileExists "src/app/settings/help/page.tsx"
    Assert-FileExists "src/app/settings/ai/page.tsx"
    Assert-FileExists "src/app/desktop/rdp/page.tsx"
    Assert-FileExists "src/app/desktop/vnc/page.tsx"
}

Invoke-Step -Title "Check command names remain stable on frontend API layer" -Action {
    Assert-Contains "src/services/api/desktop-process.ts" "desktop_process_spawn" "desktop spawn command name"
    Assert-Contains "src/services/api/desktop-process.ts" "desktop_process_get_launch_context" "desktop launch context command name"
    Assert-Contains "src/services/api/workspace-windows.ts" "workspace_windows_spawn_process" "workspace spawn command name"
    Assert-Contains "src/services/api/workspace-windows.ts" "workspace_windows_get_launch_context" "workspace launch context command name"
    Assert-Contains "src/services/api/realtime.ts" "realtime_get_config" "realtime config command name"
    Assert-Contains "src/services/api/desktop-realtime.ts" "desktop_realtime_config" "desktop realtime config command name"
}

Invoke-Step -Title "Check same-process window launch flow bridge points" -Action {
    Assert-Contains "src/services/runtime/open-workspace-window.ts" "spawnWorkspaceWindowProcess" "workspace spawn uses tauri command"
    Assert-Contains "src/services/desktop/open-desktop-process.ts" "spawnDesktopProcess" "desktop spawn uses tauri command"
    Assert-Contains "src/views/layout/app-shell-chrome.tsx" "getDesktopProcessLaunchContext" "desktop launch context bootstrap"
    Assert-Contains "src/views/layout/app-shell-chrome.tsx" "getWorkspaceWindowLaunchContext" "workspace launch context bootstrap"
    Assert-Contains "src/views/layout/app-shell-chrome.tsx" "router.replace(buildDesktopRoute(context));" "desktop route restoration"
}

Invoke-Step -Title "Check realtime contract shape on frontend" -Action {
    Assert-Contains "src/services/api/realtime.ts" "windowId: string;" "app realtime windowId field"
    Assert-Contains "src/services/api/desktop-realtime.ts" "windowId: string;" "desktop realtime windowId field"
    Assert-Contains "src/services/client/app-websocket-client.ts" "windowId: config.windowId" "websocket auth includes windowId"
}

Invoke-Step -Title "Check backend API no longer spawn child process for windows" -Action {
    Assert-NotContains "src-tauri/src/api/tauri/workspace_windows.rs" "std::process::Command" "workspace no child process spawn"
    Assert-NotContains "src-tauri/src/api/tauri/workspace_windows.rs" "Command::new" "workspace no command new"
    Assert-NotContains "src-tauri/src/api/tauri/desktop_process.rs" "std::process::Command" "desktop no child process spawn"
    Assert-NotContains "src-tauri/src/api/tauri/desktop_process.rs" "Command::new" "desktop no command new"
}

Write-Host ""
Write-Host "[done] Direct-connect frontend verification passed."

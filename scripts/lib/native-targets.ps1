# Build, package resources, release matrices and updater manifests share this catalogue.
function Get-ExportDocNativeTargets {
    $catalogue = Get-Content -LiteralPath (Join-Path $PSScriptRoot '../native-targets.json') -Raw | ConvertFrom-Json
    if ($catalogue.schemaVersion -ne 1 -or $catalogue.targets -isnot [array] -or -not $catalogue.targets.Count) {
        throw 'Invalid native target catalogue.'
    }
    return $catalogue.targets
}

function Assert-ExportDocNativePlatformArchitecture {
    param([Parameter(Mandatory)][string]$Platform, [Parameter(Mandatory)][string]$Architecture)
    $target = @(Get-ExportDocNativeTargets | Where-Object { $_.os -ceq $Platform -and $_.architecture -ceq $Architecture.ToLowerInvariant() })
    if ($target.Count -ne 1) {
        throw "Unsupported native target: $Platform/$Architecture. macOS supports ARM64 only; use aarch64-apple-darwin."
    }
    return $target[0]
}

function Resolve-ExportDocNativeTarget {
    param(
        [string]$RustTarget,
        [string]$HostPlatform = $(if ($IsWindows) { 'windows' } elseif ($IsMacOS) { 'macos' } else { 'linux' }),
        [string]$HostArchitecture = [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString().ToLowerInvariant(),
        [string]$EnvironmentTarget = $env:CARGO_BUILD_TARGET
    )
    # macOS defaults are explicit, so Cargo environment settings cannot select Intel.
    if ([string]::IsNullOrWhiteSpace($RustTarget) -and $HostPlatform -ne 'macos' -and -not [string]::IsNullOrWhiteSpace($EnvironmentTarget)) {
        $RustTarget = $EnvironmentTarget
    }
    if ([string]::IsNullOrWhiteSpace($RustTarget)) {
        $target = Assert-ExportDocNativePlatformArchitecture -Platform $HostPlatform -Architecture $HostArchitecture
        # Preserve Windows/Linux host output paths; macOS always uses its explicit ARM64 target.
        $RustTarget = if ($target.os -eq 'macos') { $target.rustTarget } else { '' }
    } else {
        $matches = @(Get-ExportDocNativeTargets | Where-Object { $_.rustTarget -ceq $RustTarget -or $RustTarget -cin $_.rustTargetAliases })
        if ($matches.Count -ne 1) {
            throw "Unsupported native Rust target: $RustTarget. macOS supports ARM64 only; use aarch64-apple-darwin."
        }
        $target = $matches[0]
    }
    return [pscustomobject]@{
        OS = $target.os; Architecture = $target.architecture; RustTarget = $RustTarget
        RuntimeIdentifier = $target.runtimeIdentifier; UpdaterKey = $target.updaterKey
    }
}

function Assert-ExportDocMacArm64Binary {
    param([Parameter(Mandatory)][string]$Path)
    $result = Invoke-ExportDocExternal -FilePath lipo -Arguments @('-archs', $Path) -CaptureOutput -TimeoutSeconds 30
    if ($result.Output.Trim() -cne 'arm64') {
        throw "macOS package input must contain ARM64 only: $Path. Obtain an arm64 build instead of an Intel or universal binary."
    }
}

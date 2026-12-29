[CmdletBinding()]
param(
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Release',
    [string]$Version,
    [string]$OutputRoot,
    [string]$RustTarget,
    [string]$CargoTargetDir,
    [switch]$PreflightOnly,
    [switch]$SkipBuild,
    [switch]$IncludeWebView2Installer,
    [switch]$NoPause
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/build-script-support.ps1')
$interactiveLaunch = Test-ExportDocPauseEnabled -NoPauseRequested $NoPause
try {
    if ($env:OS -ne 'Windows_NT') { throw 'The single-window station requires Windows and the official Windows client.' }
    if ($CargoTargetDir) { $env:CARGO_TARGET_DIR = [IO.Path]::GetFullPath($CargoTargetDir) }
    $arguments = @('-NoProfile', '-File', (Join-Path $PSScriptRoot 'build-native.ps1'), '-Edition', 'SingleWindow', '-Configuration', $Configuration, '-NoPause')
    foreach ($entry in @{ Version = $Version; OutputRoot = $OutputRoot; RustTarget = $RustTarget }.GetEnumerator()) {
        if ($entry.Value) { $arguments += @("-$($entry.Key)", $entry.Value) }
    }
    if ($PreflightOnly) { $arguments += '-PreflightOnly' }
    if ($SkipBuild) { $arguments += '-SkipBuild' }
    if ($IncludeWebView2Installer) { $arguments += '-IncludeWebView2Installer' }
    Invoke-ExportDocExternal -FilePath 'pwsh' -Arguments $arguments -WorkingDirectory (Split-Path -Parent $PSScriptRoot) -DisplayName 'Build standalone single-window station'
} catch {
    Write-ExportDocScriptFailure -ErrorRecord $_
    Wait-ExportDocInteractiveExit -Enabled $interactiveLaunch -ExitCode 1
    exit 1
}
Wait-ExportDocInteractiveExit -Enabled $interactiveLaunch -ExitCode 0

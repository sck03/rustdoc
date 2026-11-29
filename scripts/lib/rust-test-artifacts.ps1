# Inspect the pinned Cargo layout's test fingerprints, never infer from an executable name.
# Rust 1.100 stores each unit under build/<package>/<hash>/{fingerprint,out}.
# The caller applies the shared workspace, data, link and Git protections.
function Get-ExportDocRustTestArtifactPaths {
    param([Parameter(Mandatory = $true)][string]$TargetRoot)
    if (-not (Test-Path -LiteralPath $TargetRoot -PathType Container)) { return }
    if ((Get-Item -LiteralPath $TargetRoot -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
    if (-not (Test-ExportDocCargoOutputDirectory -Path $TargetRoot)) { return }
    $roots = @((Get-Item -LiteralPath $TargetRoot)) + @(Get-ChildItem -LiteralPath $TargetRoot -Directory -Force |
        Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -and $_.Name -notin @('debug', 'release', '.git') })
    foreach ($root in $roots) {
        foreach ($profileName in @('debug', 'release')) {
            $profile = Join-Path $root.FullName $profileName
            $build = Join-Path $profile 'build'
            if (-not (Test-Path -LiteralPath $build -PathType Container)) { continue }
            if (((Get-Item -LiteralPath $profile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                ((Get-Item -LiteralPath $build -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            foreach ($package in Get-ChildItem -LiteralPath $build -Directory -Force) {
                if ($package.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                foreach ($unit in Get-ChildItem -LiteralPath $package.FullName -Directory -Force) {
                    if (($unit.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $unit.Name -cnotmatch '^[a-f0-9]{16}$') { continue }
                    $fingerprint = Join-Path $unit.FullName 'fingerprint'
                    $output = Join-Path $unit.FullName 'out'
                    if (-not (Test-Path -LiteralPath $fingerprint -PathType Container) -or
                        -not (Test-Path -LiteralPath $output -PathType Container)) { continue }
                    if (((Get-Item -LiteralPath $fingerprint -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                        ((Get-Item -LiteralPath $output -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
                    foreach ($marker in Get-ChildItem -LiteralPath $fingerprint -File -Filter 'test-*.json' -Force) {
                        if ($marker.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                        if ($marker.Name -cnotmatch '^test-(lib|bin|integration-test|example)-(.+)\.json$') { continue }
                        $stem = $Matches[2].Replace('-', '_') + '-' + $unit.Name
                        $base = Join-Path $output $stem
                        foreach ($extension in @('.exe', '')) {
                            $executable = "$base$extension"
                            if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) { continue }
                            $executable
                            foreach ($sidecar in @('.d', '.pdb')) {
                                if (Test-Path -LiteralPath "$base$sidecar" -PathType Leaf) { "$base$sidecar" }
                            }
                        }
                    }
                }
            }
        }
    }
}

function Assert-ExportDocRustTestsIdle {
    param([Parameter(Mandatory = $true)][string]$TargetRoot)
    foreach ($process in Get-Process) {
        if ($process.ProcessName -in @('cargo', 'rustc', 'rustdoc')) {
            throw "Finish Cargo builds, tests and doc-tests before cleanup: $($process.ProcessName) ($($process.Id))"
        }
        if ($process.Path -and (Test-ExportDocPathUnderRoot -Path $process.Path -Root $TargetRoot)) {
            throw "A Cargo output is still running: $($process.Path) ($($process.Id))"
        }
    }
}

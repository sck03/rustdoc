param(
    [Parameter(Mandatory)][string]$Publisher,
    [string]$Architecture = 'arm64',
    [string]$Edition = 'Document',
    [string]$Version = '1.2.3',
    [string]$BundleRoot,
    [string]$OldManifest,
    [string]$ManifestName,
    [string]$Channel
)
$ErrorActionPreference = 'Stop'
$global:updaterFixtureAssets = @{ 1 = [pscustomobject]@{ id = 1; name = $ManifestName; path = $OldManifest } }
# Every GitHub operation stays inside this process and uses the isolated fixture files.
function gh {
    $global:LASTEXITCODE = 0
    $commandArguments = $args
    function Read-Option([string]$Name) { $commandArguments[[array]::IndexOf($commandArguments, $Name) + 1] }
    $operation = "$($args[0]) $($args[1])"
    if ($operation -eq 'api --method') { $operation = "api $($args[2])" }
    switch -Wildcard ($operation) {
        'release view' { if ((Read-Option '--json') -eq 'body') { 'Fixture release notes' } }
        'release upload' {
            if ($args[2] -eq $Channel) {
                $global:updaterFixtureAssets[2] = [pscustomobject]@{ id = 2; name = (Split-Path -Leaf $args[3]); path = $args[3] }
            }
        }
        'release download' {
            $name = Read-Option '--pattern'
            $asset = @($global:updaterFixtureAssets.Values | Where-Object name -eq $name)
            if ($asset.Count -ne 1) { throw "Mock release asset missing or duplicated: $name" }
            Copy-Item -LiteralPath $asset[0].path -Destination (Join-Path (Read-Option '--dir') $name)
        }
        'api repos/*/releases/tags/*' { @{ assets = @($global:updaterFixtureAssets.Values) } | ConvertTo-Json -Depth 5 -Compress }
        'api DELETE' { $global:updaterFixtureAssets.Remove([int](($args[3] -split '/')[-1])) }
        'api PATCH' { $global:updaterFixtureAssets[[int](($args[3] -split '/')[-1])].name = (Read-Option '-f').Substring(5) }
        default { throw "Unexpected mocked GitHub command: $($args -join ' ')" }
    }
}
& $Publisher -Platform macos -Architecture $Architecture -Edition $Edition -Version $Version -BundleRoot $BundleRoot -Repository fixture/repository

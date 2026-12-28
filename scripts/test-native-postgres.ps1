[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$PostgresBin,
    [ValidateRange(60, 7200)][int]$TimeoutSeconds = 3600,
    [ValidateSet('All', 'Storage', 'Engine', 'Workflows', 'Capacity', 'Maintenance', 'QueryPerformance', 'AuditStatistics', 'Organization', 'DeploymentRecovery', 'WorkflowDeployment', 'RecoveryUi', 'StorageRecovery', 'ExternalS3', 'PersonnelClearance', 'RefactorQueries', 'PermissionTargets', 'WorkflowVersions', 'ProjectRefinement', 'Workbench')][string]$Scope = 'All',
    [ValidateSet('Debug', 'Release')][string]$Configuration = 'Debug',
    [ValidateRange(200, 100000)][int]$HistoryRows = 10000,
    [ValidateRange(50, 1000)][int]$Rounds = 200,
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
if ($SkipBuild -and $Scope -ne 'ExternalS3') { throw '-SkipBuild is only supported by ExternalS3 with a previously verified current server binary.' }
. (Join-Path $PSScriptRoot 'lib/build-script-support.ps1')
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $repositoryRoot '.codex-runtime'
$testRoot = Join-Path $runtimeRoot ('native-postgres-tests/' + [Guid]::NewGuid().ToString('N'))
$dataRoot = Join-Path $testRoot 'data'
$PostgresBin = (Resolve-Path -LiteralPath $PostgresBin).Path
$extension = if ($IsWindows) { '.exe' } else { '' }
$pgCtl = Join-Path $PostgresBin "pg_ctl$extension"
$psql = Join-Path $PostgresBin "psql$extension"
$initdb = Join-Path $PostgresBin "initdb$extension"
$version = Invoke-ExportDocExternal -FilePath $pgCtl -Arguments @('--version') -CaptureOutput -TimeoutSeconds 30
if ($version.Output -notmatch 'PostgreSQL\) 18\.') { throw 'Native integration tests require PostgreSQL 18.' }
if ($Scope -eq 'ExternalS3') {
    if ($env:EXPORTDOC_S3_TEST_ISOLATED -ne '1') { throw 'External S3 validation requires dedicated test buckets.' }
    $s3Config = Get-Content -LiteralPath $env:EXPORTDOC_S3_TEST_CONFIG -Raw | ConvertFrom-Json
    if ($s3Config.targets -isnot [array] -or $s3Config.targets.Count -lt 1 -or $s3Config.targets.Count -gt 8) { throw 'Provide one to eight isolated S3 targets.' }
}
New-Item -ItemType Directory -Force -Path $testRoot, (Join-Path $runtimeRoot 'temp') | Out-Null
$password = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$passwordFile = Join-Path $testRoot 'init-password.txt'
$sqlFile = Join-Path $testRoot 'initialize.sql'
[System.IO.File]::WriteAllText($passwordFile, $password, [System.Text.UTF8Encoding]::new($false))
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
try {
    $listener.Start()
    $port = $listener.LocalEndpoint.Port
} finally { $listener.Stop() }
$environment = @{
    TEMP = Join-Path $runtimeRoot 'temp'
    TMP = Join-Path $runtimeRoot 'temp'
    PGPASSWORD = $password
    CARGO_HOME = $(if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $runtimeRoot 'cargo-home' })
    CARGO_TARGET_DIR = Get-ExportDocCargoTargetDirectory -RepositoryRoot $repositoryRoot
}
$clusterStarted = $false
$environment['EXPORTDOC_TEST_PG_BIN'] = $PostgresBin
$databaseTargets = @()
if ($Scope -eq 'All') {
    foreach ($suite in @('ORGANIZATION', 'AUDIT', 'RETENTION', 'DEPLOYMENT', 'REFINEMENT')) {
        $databaseTargets += ,@($suite, ('native_' + $suite.ToLowerInvariant()))
    }
}
function Get-SuiteEnvironment([string]$Source, [string]$Target = 'POSTGRES') {
    if ($Scope -ne 'All') { return $environment }
    $isolated = $environment.Clone()
    foreach ($role in @('APP', 'MAINTENANCE')) {
        $isolated["EXPORTDOC_TEST_$($Target)_$role"] = $environment["EXPORTDOC_TEST_$($Source)_$role"]
    }
    return $isolated
}
[string[]]$cargoProfile = @()
if ($Configuration -eq 'Release') { $cargoProfile = @('--release') }
if ($Scope -in @('All', 'Storage', 'Workflows', 'AuditStatistics', 'Organization', 'DeploymentRecovery', 'StorageRecovery', 'PersonnelClearance', 'RefactorQueries', 'PermissionTargets', 'WorkflowVersions', 'Workbench')) { $databaseTargets += ,@('POSTGRES', 'native_storage') }
if ($Scope -in @('All','Workbench')) { $databaseTargets += ,@('WORKBENCH','native_workbench') }
if ($Scope -in @('All', 'Engine', 'Workflows', 'QueryPerformance', 'DeploymentRecovery', 'WorkflowDeployment', 'ProjectRefinement')) {
    $databaseTargets += ,@('ENGINE', 'native_engine')
}
if ($Scope -in @('All', 'Engine', 'DeploymentRecovery')) {
    $databaseTargets += ,@('RECOVERY', 'native_recovery')
    $databaseTargets += ,@('RECOVERY_TARGET', 'native_recovery_target')
    $databaseTargets += ,@('PUBLICATION', 'native_publication')
}
if ($Scope -eq 'Capacity') {
    $databaseTargets += ,@('CAPACITY_ONE', 'native_capacity_1')
    $databaseTargets += ,@('CAPACITY_FOUR', 'native_capacity_4')
}
if ($Scope -in @('All', 'DeploymentRecovery', 'RecoveryUi', 'StorageRecovery')) { $databaseTargets += ,@('MAINTENANCE_WEB', 'native_maintenance_web') }
if ($Scope -in @('All', 'Maintenance')) {
    $databaseTargets += ,@('MAINTENANCE_UI', 'native_maintenance_ui')
    $databaseTargets += ,@('MAINTENANCE_TARGET', 'native_maintenance_target')
}
if ($Scope -eq 'ExternalS3') {
    for ($index = 0; $index -lt $s3Config.targets.Count; $index++) {
        $databaseTargets += ,@("S3_SOURCE_$index", "native_s3_source_$index")
        $databaseTargets += ,@("S3_TARGET_$index", "native_s3_target_$index")
    }
}
$databaseStatements = ($databaseTargets | ForEach-Object { "CREATE DATABASE $($_[1]) OWNER native_owner;" }) -join [Environment]::NewLine
try {
    Invoke-ExportDocExternal -FilePath $initdb -Arguments @('-D', $dataRoot, '-U', 'native_bootstrap', '--auth=scram-sha-256', "--pwfile=$passwordFile", '--encoding=UTF8', '--locale=C') -Environment $environment -TimeoutSeconds 120 -DisplayName 'Initialize isolated native test cluster'
    Invoke-ExportDocExternal -FilePath $pgCtl -Arguments @('-D', $dataRoot, '-l', (Join-Path $testRoot 'postgres.log'), '-o', "-h 127.0.0.1 -p $port", '-w', '-t', '30', 'start') -Environment $environment -TimeoutSeconds 40 -DisplayName 'Start isolated native test cluster'
    $clusterStarted = $true
    $sql = @"
CREATE ROLE native_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE native_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$password';
CREATE ROLE native_maintenance LOGIN NOSUPERUSER CREATEDB NOCREATEROLE PASSWORD '$password';
GRANT native_owner TO native_maintenance;
-- Isolated fault drills only; never granted by production deployment scripts.
GRANT pg_signal_backend TO native_maintenance;
$databaseStatements
"@
    [System.IO.File]::WriteAllText($sqlFile, $sql, [System.Text.UTF8Encoding]::new($false))
    $common = @('-X', '-h', '127.0.0.1', '-p', "$port", '-U', 'native_bootstrap', '-v', 'ON_ERROR_STOP=1')
    Invoke-ExportDocExternal -FilePath $psql -Arguments ($common + @('-d', 'postgres', '-f', $sqlFile)) -Environment $environment -TimeoutSeconds 60 -DisplayName 'Create independent native database roles'
    $sql = @'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO native_app;
GRANT USAGE, CREATE ON SCHEMA public TO native_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE native_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO native_app;
ALTER DEFAULT PRIVILEGES FOR ROLE native_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO native_app;
'@
    [System.IO.File]::WriteAllText($sqlFile, $sql, [System.Text.UTF8Encoding]::new($false))
    foreach ($target in $databaseTargets) {
        $database = $target[1]
        Invoke-ExportDocExternal -FilePath $psql -Arguments ($common + @('-d', $database, '-f', $sqlFile)) -Environment $environment -TimeoutSeconds 30 -DisplayName "Set minimum privileges for $database"
    }
    foreach ($target in $databaseTargets) {
        foreach ($role in @(@('APP', 'native_app'), @('MAINTENANCE', 'native_maintenance'))) {
            $environment["EXPORTDOC_TEST_$($target[0])_$($role[0])"] = "host=127.0.0.1 port=$port user=$($role[1]) password=$password dbname=$($target[1]) sslmode=disable"
        }
    }
    if ($Scope -in @('All', 'Organization')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'organization_references') + $cargoProfile + @('--', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment (Get-SuiteEnvironment 'ORGANIZATION') -TimeoutSeconds $TimeoutSeconds -DisplayName 'Organization ownership references on isolated PostgreSQL 18'
    }
    if ($Scope -eq 'ExternalS3') {
        $environment['EXPORTDOC_S3_TEST_DATABASE'] = 'PostgreSQL'
        $environment['EXPORTDOC_TEST_CONFIGURATION'] = $Configuration
        if (-not $SkipBuild) {
            Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('build', '--locked', '-p', 'export-doc-server') + $cargoProfile) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Build external storage recovery host'
        }
        Invoke-ExportDocExternal -FilePath 'node' -Arguments @('scripts/test_s3_storage_integration.mjs') -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Real PostgreSQL and S3 migration, isolated old instance and cold recovery'
    }
    if ($Scope -in @('All', 'DeploymentRecovery', 'StorageRecovery')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'retention') + $cargoProfile + @('--', 'postgres_retention', '--ignored', '--test-threads=1', '--nocapture')) -WorkingDirectory $repositoryRoot -Environment (Get-SuiteEnvironment 'RETENTION') -TimeoutSeconds $TimeoutSeconds -DisplayName 'Formal archive retention and cascade accounting on PostgreSQL 18'
    }
    if ($Scope -in @('All', 'DeploymentRecovery', 'WorkflowDeployment')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres', '--test', 'oa_deployment') + $cargoProfile + @('--', 'postgres_batch', '--ignored', '--test-threads=1', '--nocapture')) -WorkingDirectory $repositoryRoot -Environment (Get-SuiteEnvironment 'DEPLOYMENT' 'ENGINE') -TimeoutSeconds $TimeoutSeconds -DisplayName 'Atomic workflow deployment on isolated PostgreSQL 18'
    }
    if ($Scope -eq 'DeploymentRecovery') {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres', '--lib') + $cargoProfile + @('--', 'postgres_migration_and_physical_restore', '--ignored', '--test-threads=1', '--nocapture')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Snapshot-aligned PostgreSQL recovery package'
    }
    if ($Scope -in @('All', 'DeploymentRecovery', 'RecoveryUi', 'StorageRecovery', 'Maintenance')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('build', '--locked', '-p', 'export-doc-server') + $cargoProfile) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Build independent recovery maintenance host'
    }
    if ($Scope -in @('All', 'DeploymentRecovery', 'RecoveryUi', 'StorageRecovery')) {
        Invoke-ExportDocExternal -FilePath 'node' -Arguments @('scripts/test_recovery_maintenance_ui.mjs') -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds 180 -DisplayName 'Independent recovery React HTTP authentication and empty-database startup'
    }
    if ($Scope -in @('All', 'AuditStatistics')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'audit_statistics') + $cargoProfile + @('--', 'postgres_audit', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment (Get-SuiteEnvironment 'AUDIT') -TimeoutSeconds $TimeoutSeconds -DisplayName 'Exact read-only audit statistics on isolated PostgreSQL 18'
    }
    if ($Scope -in @('All', 'PersonnelClearance')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'personnel_clearance') + $cargoProfile + @('--', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Bounded personnel clearance on isolated PostgreSQL 18'
    }
    if ($Scope -in @('All', 'ProjectRefinement')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres,excel,invoice-transfer', '--test', 'project_refinement') + $cargoProfile + @('--', '--ignored', '--test-threads=1', '--nocapture')) -WorkingDirectory $repositoryRoot -Environment (Get-SuiteEnvironment 'REFINEMENT' 'ENGINE') -TimeoutSeconds $TimeoutSeconds -DisplayName 'Least-privilege candidates and fulfillment handover on PostgreSQL 18'
    }
    if ($Scope -eq 'WorkflowVersions') {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'contract') + $cargoProfile + @('--', 'postgres_workflow_version_summaries', '--ignored', '--exact', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Bounded workflow version summaries on PostgreSQL 18'
    }
    if ($Scope -eq 'PermissionTargets') {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'contract') + $cargoProfile + @('--', 'postgres_permission_targets', '--ignored', '--exact', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Paged permission targets on PostgreSQL 18'
    }
    if ($Scope -eq 'RefactorQueries') {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'contract') + $cargoProfile + @('--', 'postgres_refactor_query_regressions', '--ignored', '--exact', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Exact interval and paged account query regressions on PostgreSQL 18'
    }
    if ($Scope -in @('All', 'Storage', 'Workflows', 'Workbench')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--lib') + $cargoProfile + @('--', 'postgres', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Native PostgreSQL constraints and network cancellation'
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-storage', '--features', 'postgres', '--test', 'contract') + $cargoProfile + @('--', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Native PostgreSQL storage contract'
    }
    if ($Scope -in @('All','Workbench')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test','--locked','-p','export-doc-engine','--features','postgres,information','--test','workbench') + $cargoProfile + @('--','postgres_account_private_workbench_contract','--ignored','--exact','--test-threads=1','--nocapture')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Account-private workbench contract on isolated PostgreSQL 18'
    }
    if ($Scope -in @('All', 'Engine')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres,excel', '--lib') + $cargoProfile + @('--', 'postgres', '--ignored', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Native PostgreSQL recovery and output publication'
    }
    if ($Scope -in @('All', 'Engine', 'Workflows')) {
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres,excel,single-window,mail,information', '--test', 'team_service') + $cargoProfile + @('--', '--ignored', '--test-threads=1', '--nocapture')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Native PostgreSQL team and organization workflows'
    }
    if ($Scope -eq 'Capacity') {
        $environment['EXPORTDOC_CAPACITY_ISOLATED'] = '1'
        $environment['EXPORTDOC_CAPACITY_CONFIGURATION'] = $Configuration
        $environment['EXPORTDOC_CAPACITY_HISTORY_ROWS'] = "$HistoryRows"
        $environment['EXPORTDOC_CAPACITY_ROUNDS'] = "$Rounds"
        $buildArguments = @('build', '--locked', '-p', 'export-doc-server') + $cargoProfile
        Invoke-ExportDocExternal -FilePath 'cargo' -Arguments $buildArguments -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Build the measured Rust HTTP service'
        Invoke-ExportDocExternal -FilePath 'node' -Arguments @('scripts/test_native_capacity.mjs') -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Twenty-session query, approval and PDF capacity comparison'
    }
    if ($Scope -eq 'QueryPerformance') {
        if ($env:EXPORTDOC_QUERY_BENCH_MODE -notin @('baseline', 'current')) { throw 'Set EXPORTDOC_QUERY_BENCH_MODE to baseline or current explicitly.' }
        foreach ($provider in @('sqlite', 'postgres')) {
            $testName = if ($provider -eq 'postgres') { 'team_query_costs' } else { 'sqlite_query_costs' }
            Invoke-ExportDocExternal -FilePath 'cargo' -Arguments (@('test', '--locked', '-p', 'export-doc-engine', '--features', 'postgres,excel', '--lib') + $cargoProfile + @('--', "engine::invoice_maintenance::query_performance::$testName", '--exact', '--ignored', '--nocapture', '--test-threads=1')) -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName "Isolated $provider query/lock/memory measurement"
        }
    }
    if ($Scope -in @('All', 'Maintenance')) {
        $environment['EXPORTDOC_MAINTENANCE_ISOLATED'] = '1'
        $environment['EXPORTDOC_TEST_CONFIGURATION'] = $Configuration
        Invoke-ExportDocExternal -FilePath 'node' -Arguments @('scripts/test_postgres_maintenance_ui.mjs') -WorkingDirectory $repositoryRoot -Environment $environment -TimeoutSeconds $TimeoutSeconds -DisplayName 'Real React and PostgreSQL backup, migration and offline recovery'
    }
    [ordered]@{ schemaVersion = 1; database = 'PostgreSQL 18'; scope = $Scope; configuration = $Configuration; succeeded = $true; completedAt = [DateTimeOffset]::UtcNow.ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $testRoot 'result.json') -Encoding utf8
    Write-Host "Native PostgreSQL evidence: $testRoot"
} finally {
    if ($clusterStarted -or (Test-Path -LiteralPath (Join-Path $dataRoot 'postmaster.pid'))) {
        Invoke-ExportDocExternal -FilePath $pgCtl -Arguments @('-D', $dataRoot, '-m', 'fast', '-w', '-t', '30', 'stop') -Environment $environment -TimeoutSeconds 40 -DisplayName 'Stop isolated native test cluster'
    }
    foreach ($file in @($passwordFile, $sqlFile)) {
        if (-not (Test-ExportDocPathUnderRoot -Path $file -Root $testRoot)) { throw 'Test secret cleanup escaped its workspace.' }
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
    }
}

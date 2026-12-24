<#
.SYNOPSIS
    Restore drill, step 3: compare exact row counts of every table between a source database and
    the copy restored from its backup (BLK-DR-01).
.DESCRIPTION
    `scripts/backup-db.ps1 -TestRestore` proves that a dump restores and that core tables exist.
    This script proves the restored copy holds the same data: it counts every row of every base
    table in schema "public" in both databases and fails if any table differs.

    Read-only on both databases. Take the backup while nothing writes to the source (no dev server,
    no e2e run), or counts of busy tables will differ for honest reasons.
.EXAMPLE
    ./scripts/ops/restore-verify.ps1 -SourceDatabase amburax_identity -RestoredDatabase amburax_restore_drill_20261224
.NOTES
    Exit code 0 when every table matches, 1 otherwise. See docs/release/RESTORE_DRILL_RUNBOOK.md.
#>
param(
    [string]$ContainerName = 'amburax-postgres',
    [string]$DbUser = $(if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { 'amburax' }),
    [Parameter(Mandatory = $true)][string]$SourceDatabase,
    [Parameter(Mandatory = $true)][string]$RestoredDatabase
)

$ErrorActionPreference = 'Stop'

foreach ($name in @($SourceDatabase, $RestoredDatabase)) {
    if ($name -notmatch '^[a-zA-Z0-9_]+$') { throw "Database name '$name' must be letters, digits and underscores only." }
}

# One row per base table: "<table>|<exact row count>".
$countSql = @"
SELECT table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
 ORDER BY table_name;
"@

function Get-RowCounts([string]$Database) {
    $out = docker exec $ContainerName psql -U $DbUser -d $Database -t -A -v ON_ERROR_STOP=1 -c $countSql
    if ($LASTEXITCODE -ne 0) { throw "Counting rows in '$Database' failed (exit $LASTEXITCODE)." }
    $map = @{}
    foreach ($line in ($out -split "`r?`n")) {
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        $parts = $line.Split('|')
        $map[$parts[0]] = [long]$parts[1]
    }
    return $map
}

$source = Get-RowCounts $SourceDatabase
$restored = Get-RowCounts $RestoredDatabase

$tables = @($source.Keys + $restored.Keys | Sort-Object -Unique)
$mismatches = 0
$totalRows = 0
foreach ($t in $tables) {
    $s = if ($source.ContainsKey($t)) { $source[$t] } else { $null }
    $r = if ($restored.ContainsKey($t)) { $restored[$t] } else { $null }
    if ($null -ne $s) { $totalRows += $s }
    if ($s -ne $r) {
        $mismatches++
        Write-Host ("MISMATCH  {0,-45} source={1} restored={2}" -f $t, $s, $r) -ForegroundColor Red
    }
}

Write-Host ("Tables compared: {0}. Rows in source: {1}. Mismatched tables: {2}." -f $tables.Count, $totalRows, $mismatches)
if ($mismatches -gt 0) {
    Write-Host "[FAIL] The restored copy does not match the source." -ForegroundColor Red
    exit 1
}
Write-Host "[PASS] Every table in the restored copy has the same row count as the source." -ForegroundColor Green
exit 0

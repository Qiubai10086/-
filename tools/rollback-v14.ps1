param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$releaseRoot = Split-Path $PSScriptRoot -Parent
$backupRoot = Join-Path $releaseRoot '.local/backups/v14-final'
$archive = Join-Path $backupRoot 'v14-web-deploy.zip'
$record = Get-Content -LiteralPath (Join-Path $backupRoot 'manifest.json') -Raw | ConvertFrom-Json
if ($record.sourceMainCommit -ne 'e4442c24b53158540ba73cd0295616d3e0333264' -or
    $record.platformVersion -ne 14) { throw 'Unexpected v14 backup record' }
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLower() -ne $record.archiveSha256) {
    throw 'v14 backup digest mismatch; no publication attempted'
}
$restorePath = Join-Path $releaseRoot ('.local/tmp/v14-rollback-' + [guid]::NewGuid().ToString('N'))
$resolvedRestorePath = [IO.Path]::GetFullPath($restorePath)
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $releaseRoot '.local/tmp')) + [IO.Path]::DirectorySeparatorChar
if (-not $resolvedRestorePath.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Rollback directory outside project temporary area'
}
Expand-Archive -LiteralPath $archive -DestinationPath $resolvedRestorePath
foreach ($file in $record.files) {
    $filePath = Join-Path $resolvedRestorePath $file.path
    if ((Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLower() -ne $file.sha256) {
        throw 'Restored v14 file digest mismatch'
    }
}
if ($CheckOnly) {
    [PSCustomObject]@{Verified=$true;SourceCommit=$record.sourceMainCommit;Directory=$resolvedRestorePath} | ConvertTo-Json
    exit 0
}
$releaseCli = Join-Path $releaseRoot '.local/tools/meoo/node_modules/@aliyun-meoo/cli/bin/meoo.js'
if (-not (Test-Path -LiteralPath $releaseCli)) { throw 'Project Meoo CLI unavailable; no publication attempted' }
$env:TEMP = Join-Path $releaseRoot '.local/tmp'
$env:TMP = $env:TEMP
$env:MISE_DATA_DIR = Join-Path $releaseRoot '.local/tools/mise-data'
$env:MISE_CACHE_DIR = Join-Path $releaseRoot '.local/cache/mise'
$env:MISE_CONFIG_DIR = Join-Path $releaseRoot '.local/tools/mise-config'
$env:PATH = (Join-Path $releaseRoot '.local/tools/mise') + [IO.Path]::PathSeparator + $env:PATH
Push-Location $resolvedRestorePath
try {
    & node $releaseCli deploy --force --skip-push --project yqj4mzcwa94s
    if ($LASTEXITCODE -ne 0) { throw 'v14 redeployment failed; report without patching production' }
} finally { Pop-Location }

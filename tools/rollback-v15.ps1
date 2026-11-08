param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$releaseRoot = Split-Path $PSScriptRoot -Parent
$backupRoot = Join-Path $releaseRoot '.local/backups/v15-final'
$archive = Join-Path $backupRoot 'v15-web-deploy.zip'
$record = Get-Content -LiteralPath (Join-Path $backupRoot 'manifest.json') -Raw | ConvertFrom-Json
if ($record.sourceMainCommit -ne '8cfdced25a9f9e966b8969f5f362e1b93f933cb0' -or
    $record.platformVersion -ne 15) { throw 'Unexpected v15 backup record' }
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLower() -ne $record.archiveSha256) {
    throw 'v15 backup digest mismatch; no publication attempted'
}
$restorePath = Join-Path $releaseRoot ('.local/tmp/v15-rollback-' + [guid]::NewGuid().ToString('N'))
$resolvedRestorePath = [IO.Path]::GetFullPath($restorePath)
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $releaseRoot '.local/tmp')) + [IO.Path]::DirectorySeparatorChar
if (-not $resolvedRestorePath.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Rollback directory outside project temporary area'
}
Expand-Archive -LiteralPath $archive -DestinationPath $resolvedRestorePath
foreach ($file in $record.files) {
    $filePath = Join-Path $resolvedRestorePath $file.path
    if ((Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLower() -ne $file.sha256) {
        throw 'Restored v15 file digest mismatch'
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
    if ($LASTEXITCODE -ne 0) { throw 'v15 redeployment failed; report without patching production' }
} finally { Pop-Location }

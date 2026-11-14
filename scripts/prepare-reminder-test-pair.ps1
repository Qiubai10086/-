param([switch]$Offline)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$python=Join-Path $projectRoot '.local/tools/mise-data/installs/python/3.12.15/python.exe'
$previous=[Environment]::GetEnvironmentVariable('CHAZHI_S4_TEST_TOOLS','Process')
$artifactDir=Join-Path $projectRoot '.local/artifacts/android-preflight'
$reportDir=Join-Path $projectRoot '.local/artifacts/hark2-102/d4'
New-Item -ItemType Directory -Force $artifactDir,$reportDir | Out-Null
try {
    foreach($kind in @('test','clean')) {
        $env:CHAZHI_S4_TEST_TOOLS=if($kind -eq 'test'){'1'}else{'0'}
        $arguments=@('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $PSScriptRoot 'build-android.ps1'),'-Variant','Release','-VersionCode','8','-UnsignedRelease')
        if($Offline){$arguments+='-Offline'}
        & powershell.exe @arguments
        if($LASTEXITCODE -ne 0){throw "Failed $kind build; signing has not started."}
        $output=Join-Path $artifactDir $(if($kind -eq 'test'){'s4-test-unsigned.apk'}else{'s4-final-unsigned.apk'})
        Copy-Item -LiteralPath (Join-Path $artifactDir 'chazhi-1.0.2-unsigned.apk') -Destination $output -Force
        & $python -B (Join-Path $PSScriptRoot 'check-android-test-package.py') --apk $output --expect $kind --report (Join-Path $reportDir "$kind-package.json")
        if($LASTEXITCODE -ne 0){throw "Failed $kind package boundary check; do not sign."}
        # Keep the two source-set test results separate; the clean build omits fixture tests.
        $suites=Get-ChildItem (Join-Path $projectRoot 'android/app/build/test-results/testReleaseUnitTest') -Filter 'TEST-*.xml' | ForEach-Object {
            [xml]$xml=Get-Content -LiteralPath $_.FullName -Raw -Encoding UTF8
            [pscustomobject]@{name=$xml.testsuite.name;tests=[int]$xml.testsuite.tests;failures=[int]$xml.testsuite.failures;errors=[int]$xml.testsuite.errors}
        }
        [IO.File]::WriteAllText((Join-Path $reportDir "$kind-tests.json"),($suites|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
    }
} finally {
    [Environment]::SetEnvironmentVariable('CHAZHI_S4_TEST_TOOLS',$previous,'Process')
}
Write-Host 'Both unsigned packages passed boundary checks. No signing or device operation performed.'
Write-Host 'User signing command: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sign-android-release.ps1 -StoreFile C:\Users\L\powershell -PreparedS4Pair'

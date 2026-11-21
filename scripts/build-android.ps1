param(
    [ValidateSet('Debug','Release')][string]$Variant = 'Debug',
    [ValidateRange(17,2100000000)][int]$VersionCode = 17,
    [switch]$UnsignedRelease,
    [switch]$Offline
)
$ErrorActionPreference = 'Stop'
if ($UnsignedRelease -and $Variant -ne 'Release') { throw '-UnsignedRelease requires -Variant Release.' }
$projectRoot = Split-Path -Parent $PSScriptRoot
$buildRoot = $projectRoot
$buildDrive = $null
# Windows Java argument files use the system codepage. An ASCII drive alias
# avoids corrupting this project's Chinese paths; it refers to the SAME tree.
if ($projectRoot -match '[^\x00-\x7F]') {
    $occupiedDrives = [IO.DriveInfo]::GetDrives().Name
    $buildDrive = @('Z','Y','X','W','V','U','T','S','R','Q','P') | Where-Object { ($_.ToString()+':\') -notin $occupiedDrives } | Select-Object -First 1
    if (-not $buildDrive) { throw 'No free temporary drive letter for the existing workspace.' }
    & subst.exe ($buildDrive+':') $projectRoot
    if ($LASTEXITCODE -ne 0) { throw 'Could not create temporary workspace alias.' }
    $buildRoot = $buildDrive+':\'
}
try {
Set-Location -LiteralPath $buildRoot
$env:ANDROID_HOME = Join-Path $buildRoot '.local/tools/android-sdk'
$env:GRADLE_USER_HOME = Join-Path $buildRoot '.local/cache/gradle'
$env:ANDROID_USER_HOME = Join-Path $buildRoot '.local/cache/android-user'
New-Item -ItemType Directory -Force $env:ANDROID_USER_HOME | Out-Null
$env:TEMP = Join-Path $buildRoot '.local/tmp'
$env:TMP = $env:TEMP
$env:CHAZHI_DEBUG_KEYSTORE = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.android/debug.keystore'
[IO.File]::WriteAllText((Join-Path $buildRoot 'android/local.properties'),('sdk.dir='+$env:ANDROID_HOME.Replace('\','/')),[Text.UTF8Encoding]::new($false))
# Prefer the existing JDK 21, without changing Windows or other projects.
if (Test-Path -LiteralPath 'D:/bin/javac.exe') { $env:JAVA_HOME = 'D:\' }
if (-not $env:JAVA_HOME) { throw 'Set JAVA_HOME to JDK 21 before building.' }
# This machine's JDK lives at the drive root and reports java.home as "D:"
# (drive-relative). Give Gradle/Javac an absolute home for this process only.
if ($env:JAVA_HOME.TrimEnd('\','/') -eq 'D:') { $env:JAVA_TOOL_OPTIONS = '-Djava.home=D:/' }
# Java does not consume HTTPS_PROXY automatically, unlike npm/Python here.
# Use the existing credential-free proxy only for this build process.
if ($env:HTTPS_PROXY) {
    $buildProxyUri = [Uri]$env:HTTPS_PROXY
    if ($buildProxyUri.Scheme -eq 'http' -and -not $buildProxyUri.UserInfo) {
        $env:JAVA_TOOL_OPTIONS += " -Dhttps.proxyHost=$($buildProxyUri.Host) -Dhttps.proxyPort=$($buildProxyUri.Port) -Dhttp.proxyHost=$($buildProxyUri.Host) -Dhttp.proxyPort=$($buildProxyUri.Port) -Dhttp.nonProxyHosts=localhost|127.*"
    }
}
$env:JAVA_TOOL_OPTIONS += (' -Duser.home="'+$env:ANDROID_USER_HOME.Replace('\','/')+'"')
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
# With Java's tool-cache home isolated, AGP cannot auto-create its default key
# in the real profile. Create the standard Android debug key there if absent.
if (-not (Test-Path -LiteralPath $env:CHAZHI_DEBUG_KEYSTORE)) {
    New-Item -ItemType Directory -Force (Split-Path -Parent $env:CHAZHI_DEBUG_KEYSTORE) | Out-Null
    & (Join-Path $env:JAVA_HOME 'bin/keytool.exe') -genkeypair -keystore $env:CHAZHI_DEBUG_KEYSTORE -storetype JKS -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Android Debug,O=Android,C=US'
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
node scripts/prepare-android.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node scripts/prepare-kotlin-reference.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& node_modules/.bin/cap.cmd sync android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$gradleExe = Join-Path $buildRoot '.local/tools/gradle-8.14.3/bin/gradle.bat'
if (-not (Test-Path -LiteralPath $gradleExe)) { $gradleExe = Join-Path $buildRoot 'android/gradlew.bat' }
$buildTasks = @('-p','android','--no-daemon','--console=plain',"assemble$Variant","test${Variant}UnitTest","-PchazhiVersionCode=$VersionCode")
if ($Offline) { $buildTasks += '--offline' }
if ($Variant -eq 'Release') {
    if ($UnsignedRelease) { $buildTasks += '-PchazhiUnsigned=true' }
    else { $buildTasks += '-PchazhiRequireSigning=true' }
}
& $gradleExe @buildTasks
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Variant -eq 'Release') {
    if ($UnsignedRelease) { $artifactPath = Join-Path $buildRoot '.local/artifacts/android-preflight/chazhi-1.0.11-unsigned.apk' }
    elseif ($VersionCode -eq 17) { $artifactPath = Join-Path $buildRoot '.local/artifacts/android-release/chazhi-1.0.11.apk' }
    else { $artifactPath = Join-Path $buildRoot ".local/tmp/android-upgrade/chazhi-1.0.11-code$VersionCode-test.apk" }
    New-Item -ItemType Directory -Force (Split-Path -Parent $artifactPath) | Out-Null
    Copy-Item -LiteralPath (Join-Path $buildRoot 'android/app/build/outputs/apk/release/chazhi-1.0.11.apk') -Destination $artifactPath -Force
    Write-Host "APK: $artifactPath"
}
exit 0
} finally {
    Set-Location -LiteralPath $projectRoot
    [IO.File]::WriteAllText((Join-Path $projectRoot 'android/local.properties'),('sdk.dir='+(Join-Path $projectRoot '.local/tools/android-sdk').Replace('\','/')),[Text.UTF8Encoding]::new($false))
    if ($buildDrive) { & subst.exe ($buildDrive+':') /d }
}

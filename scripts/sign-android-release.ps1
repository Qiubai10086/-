param([string]$StoreFile, [string]$KeyAlias, [switch]$PreparedS4Pair, [switch]$PreparedRelease)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd('\','/')
if ($PreparedS4Pair -and $PreparedRelease) { throw '请选择一种签名方式。' }
Write-Host '请在自己的终端操作。不要把密码发给 Codex，也不要开启终端录屏或转录。'
if (-not $StoreFile) {
    $StoreFile = (Read-Host '输入原密钥库文件的完整路径').Trim().Trim('"')
    if (-not $StoreFile) { throw '没有提供原密钥库文件。' }
}
$StoreFile = [IO.Path]::GetFullPath($StoreFile)
if ($StoreFile.StartsWith($projectRoot+'\',[StringComparison]::OrdinalIgnoreCase) -or $StoreFile -eq $projectRoot) {
    throw '密钥必须放在仓库之外，请重新选择。'
}
if (-not (Test-Path -LiteralPath $StoreFile -PathType Leaf)) { throw '请填写原 1.0.0 密钥库文件的完整路径。' }
Write-Host '使用原 1.0.0 密钥，不覆盖、不重新生成。'
Write-Host '请自行把密钥文件和密码分别备份两份。丢失密钥或密码后，无法覆盖升级已安装的正式版。'
$password = Read-Host '输入原密钥密码，供本次签名使用（不保存到文件）' -AsSecureString
if ($password.Length -eq 0) { throw '密码不能为空。' }
$names = @('CHAZHI_STORE_FILE','CHAZHI_STORE_PASSWORD','CHAZHI_KEY_ALIAS','CHAZHI_KEY_PASSWORD')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
$pointer = [IntPtr]::Zero
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    $env:CHAZHI_STORE_FILE = $StoreFile
    $env:CHAZHI_STORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $env:CHAZHI_KEY_PASSWORD = $env:CHAZHI_STORE_PASSWORD
    # Standard Java KeyStore API; no parsing localized keytool text, no getKey().
    # Only a matched alias is returned; the password remains in this environment.
    $javaExe = if (Test-Path -LiteralPath 'D:/bin/java.exe') { 'D:/bin/java.exe' } else { 'java.exe' }
    $javaArgs = @('-Dfile.encoding=UTF-8',('-Djava.io.tmpdir='+(Join-Path $projectRoot '.local/tmp')))
    if ($javaExe -eq 'D:/bin/java.exe') { $javaArgs = @('-Djava.home=D:/') + $javaArgs }
    $env:CHAZHI_KEY_ALIAS = $KeyAlias
    $aliasInfo = (& $javaExe @javaArgs (Join-Path $PSScriptRoot 'SelectSigningAlias.java')) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $aliasInfo -notmatch '^ALIAS64:([A-Za-z0-9+/=]+)$') { throw '原证书核对失败，已停止。只把上面的英文错误类型告诉 Codex，密码不用发。' }
    $env:CHAZHI_KEY_ALIAS = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Matches[1]))
    $aliasInfo = $null
    Write-Host '已找到与 1.0.0 证书一致的密钥，开始签名。'
    if ($PreparedRelease -or $PreparedS4Pair) {
        $signer = Join-Path $projectRoot '.local/tools/android-sdk/build-tools/36.0.0/lib/apksigner.jar'
        $packages = if ($PreparedRelease) { @{input='chazhi-1.0.10-unsigned.apk';output='chazhi-1.0.10.apk'} }
            else { @{input='s4-test-1.0.10-unsigned.apk';output='s4-test-1.0.10.apk'},@{input='s4-final-1.0.10-unsigned.apk';output='chazhi-1.0.10.apk'} }
        foreach ($package in $packages) {
            $inputApk = Join-Path $projectRoot ('.local/artifacts/android-preflight/'+$package.input)
            if (-not (Test-Path -LiteralPath $inputApk -PathType Leaf)) { throw '找不到待签名包。' }
            $outputApk = Join-Path $projectRoot ('.local/artifacts/android-release/'+$package.output)
            New-Item -ItemType Directory -Path (Split-Path -Parent $outputApk) -Force | Out-Null
            & $javaExe @javaArgs -jar $signer sign --ks $StoreFile --ks-key-alias $env:CHAZHI_KEY_ALIAS --ks-pass env:CHAZHI_STORE_PASSWORD --key-pass env:CHAZHI_KEY_PASSWORD --v4-signing-enabled false --out $outputApk $inputApk
            if ($LASTEXITCODE -ne 0) { throw '预备包签名失败；只告诉 Codex 错误类型。' }
            & $javaExe @javaArgs -jar $signer verify $outputApk
            if ($LASTEXITCODE -ne 0) { throw '签名验证失败；只告诉 Codex 错误类型。' }
        }
    } else {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-android.ps1') -Variant Release -VersionCode 16 -Offline
        if ($LASTEXITCODE -ne 0) { throw '正式包构建失败，已停止。不要把完整终端内容发给 Codex，只告诉它错误类型。' }
    }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') }
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $password.Dispose()
}
Write-Host '1.0.10 签名包已做好。回聊天告诉 Codex「签好了」，密码不用发。'

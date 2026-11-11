param([string]$StoreFile, [string]$KeyAlias)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd('\','/')
$defaultKey = Join-Path ([Environment]::GetFolderPath('MyDocuments')) '查之签名/chazhi-release.p12'
Write-Host '请在自己的终端操作。不要把密码发给 Codex，也不要开启终端录屏或转录。'
if (-not $StoreFile) {
    $chosen = Read-Host "密钥保存到哪里？直接回车使用 $defaultKey"
    $StoreFile = if ($chosen) { $chosen.Trim('"') } else { $defaultKey }
}
$StoreFile = [IO.Path]::GetFullPath($StoreFile)
if ($StoreFile.StartsWith($projectRoot+'\',[StringComparison]::OrdinalIgnoreCase) -or $StoreFile -eq $projectRoot) {
    throw '密钥必须放在仓库之外，请重新选择。'
}
if (-not (Test-Path -LiteralPath $StoreFile)) { throw '1.0.2 必须使用原 1.0.0 的密钥，请选择原文件，不要新建密钥。' }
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
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-android.ps1') -Variant Release -VersionCode 8 -Offline
    if ($LASTEXITCODE -ne 0) { throw '正式包构建失败，已停止。不要把完整终端内容发给 Codex，只告诉它错误类型。' }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') }
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $password.Dispose()
}
# GitHub is authorized only after the signing password has left the process environment.
& cmd.exe /c 'gh auth status >nul 2>&1'
if ($LASTEXITCODE -ne 0) {
    Write-Host '接下来连接 GitHub，用于创建私有草稿。请按提示在浏览器点授权，不需要把验证码或密码发给 Codex。'
    & gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key
    if ($LASTEXITCODE -ne 0) { throw '1.0.2 签名包已经做好，但 GitHub 授权未完成。回聊天说明即可，不要发密码。' }
}
Write-Host '1.0.2 签名包已做好，GitHub 已连接。回聊天告诉 Codex：签名包做好了。密码不用发。'

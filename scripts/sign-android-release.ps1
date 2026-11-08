param([string]$StoreFile, [string]$KeyAlias = 'chazhi')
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
$keytool = if (Test-Path -LiteralPath 'D:/bin/keytool.exe') { 'D:/bin/keytool.exe' } else { 'keytool.exe' }
if (-not (Test-Path -LiteralPath $StoreFile)) {
    New-Item -ItemType Directory -Force (Split-Path -Parent $StoreFile) | Out-Null
    Write-Host '现在由 keytool 生成密钥。请自己设置并确认密码；输入时不显示字符。'
    $keytoolArgs = @('-genkeypair','-storetype','PKCS12','-keystore',$StoreFile,'-alias',$KeyAlias,'-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Chazhi')
    if ($keytool -eq 'D:/bin/keytool.exe') { $keytoolArgs += '-J-Djava.home=D:/' }
    & $keytool @keytoolArgs
    if ($LASTEXITCODE -ne 0) { throw '密钥生成没有完成，停止构建。' }
} else { Write-Host '使用你选定的现有密钥，不覆盖、不重新生成。' }
Write-Host '请自行把密钥文件和密码分别备份两份。丢失密钥或密码后，无法覆盖升级已安装的正式版。'
$password = Read-Host '再输入刚才的密码，供本次两次签名使用（不保存到文件）' -AsSecureString
if ($password.Length -eq 0) { throw '密码不能为空。' }
$names = @('CHAZHI_STORE_FILE','CHAZHI_STORE_PASSWORD','CHAZHI_KEY_ALIAS','CHAZHI_KEY_PASSWORD')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
$pointer = [IntPtr]::Zero
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    $env:CHAZHI_STORE_FILE = $StoreFile
    $env:CHAZHI_KEY_ALIAS = $KeyAlias
    $env:CHAZHI_STORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $env:CHAZHI_KEY_PASSWORD = $env:CHAZHI_STORE_PASSWORD
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-android.ps1') -Variant Release -VersionCode 4
    if ($LASTEXITCODE -ne 0) { throw '正式包构建失败，已停止。不要把完整终端内容发给 Codex，只告诉它错误类型。' }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-android.ps1') -Variant Release -VersionCode 5
    if ($LASTEXITCODE -ne 0) { throw '覆盖测试包构建失败，已停止。' }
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
    if ($LASTEXITCODE -ne 0) { throw '两个签名包已经做好，但 GitHub 授权未完成。回聊天说明即可，不要发密码。' }
}
Write-Host '两个签名包已做好，GitHub 已连接。回聊天告诉 Codex：签名包做好了。密码不用发。'

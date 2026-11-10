# Fictional public metadata only. Do not open a real keystore in agent tests.
$ErrorActionPreference = 'Stop'
$tokens = $null; $parseErrors = $null
$scriptPath = Join-Path $PSScriptRoot '../scripts/sign-android-release.ps1'
$ast = [Management.Automation.Language.Parser]::ParseFile($scriptPath,[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) { throw 'Signing helper PowerShell syntax error.' }
$selection = $ast.Find({param($node) $node -is [Management.Automation.Language.AssignmentStatementAst] -and $node.Left.Extent.Text -eq '$matchingAliases'},$true).Extent.Text
if (-not $selection) { throw 'Signing helper alias selection missing.' }
$expectedCertificate = 'a' * 64
function Entry([string]$name,[string]$type='PrivateKeyEntry',[string]$fingerprint=('a'*64)) {
    "Alias name: $name`nCreation date: Nov 8, 2026`nEntry type: $type`nCertificate fingerprints:`n SHA256: $fingerprint`n"
}
$cases = @(
    @{info=(Entry 'release-key'); alias=''; count=1; chosen='release-key'},
    @{info=(Entry 'different-key' 'PrivateKeyEntry' ('b'*64)); alias=''; count=0},
    @{info=(Entry 'public-only' 'trustedCertEntry'); alias=''; count=0},
    @{info=((Entry 'first')+(Entry 'second')); alias=''; count=2},
    @{info=((Entry 'first')+(Entry 'second')); alias='second'; count=1; chosen='second'},
    @{info=((Entry 'release-key').Replace("`n","`r`n")); alias=''; count=1; chosen='release-key'}
)
foreach ($case in $cases) {
    $keyInfo = $case.info; $KeyAlias = $case.alias
    Invoke-Expression $selection
    if ($matchingAliases.Count -ne $case.count) { throw 'Unexpected matching key count.' }
    if ($case.chosen -and $matchingAliases[0] -ne $case.chosen) { throw 'Incorrect alias selected.' }
}
Write-Output 'Signing alias checks: 6/6 passed (synthetic metadata; no real key opened).'

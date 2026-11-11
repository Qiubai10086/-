# Only fictional certificate metadata. Never opens the user's keystore.
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$scriptPath=Join-Path $PSScriptRoot '../scripts/sign-android-release.ps1'
$tokens=$null;$parseErrors=$null
[Management.Automation.Language.Parser]::ParseFile($scriptPath,[ref]$tokens,[ref]$parseErrors)|Out-Null
if($parseErrors.Count){throw 'Signing helper PowerShell syntax error.'}
$outputDir=Join-Path $projectRoot '.local/tmp/signing-helper-tests'
New-Item -ItemType Directory -Path $outputDir -Force|Out-Null
& D:/bin/javac.exe '-J-Djava.home=D:/' -encoding UTF-8 -d $outputDir (Join-Path $projectRoot 'scripts/SelectSigningAlias.java') (Join-Path $PSScriptRoot 'SigningAliasTest.java')
if($LASTEXITCODE -ne 0){throw 'Synthetic signing tests did not compile.'}
& D:/bin/java.exe '-Djava.home=D:/' -cp $outputDir SigningAliasTest
if($LASTEXITCODE -ne 0){throw 'Synthetic signing tests failed.'}

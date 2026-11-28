#Requires -Version 5.1
# Production entry point: bundled Type0016 only. No alternate SDK or external search.
param()
$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
try {
    . (Join-Path $scriptDir 'Resolve-NikonSdk.ps1')
    $sdkDir = Resolve-HappyPixNikonSdk -ScriptDir $scriptDir
    [Console]::Error.WriteLine("Nikon SDK selection: $sdkDir (bundled Type0016 only)")
} catch {
    [Console]::Out.WriteLine((@{ id=0; ok=$false; error=$_.Exception.Message } | ConvertTo-Json -Compress))
    exit 1
}
$global:LASTEXITCODE = 0
& (Join-Path $scriptDir 'Type0016Bridge.ps1') -SdkDir $sdkDir
exit $LASTEXITCODE

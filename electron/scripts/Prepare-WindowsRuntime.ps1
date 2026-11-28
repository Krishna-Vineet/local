#Requires -Version 5.1
# Build-time only. The guest PC does not need to download the prerequisite.
param([string]$Destination = (Join-Path $PSScriptRoot '../resources/runtime/VC_redist.x64.exe'))
$ErrorActionPreference = 'Stop'
# npm/electron-builder launched from pwsh can inherit PowerShell 7 module paths.
# Only load Windows PowerShell's own compatible modules in this 5.1 process.
$env:PSModulePath = Join-Path $PSHOME 'Modules'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Assert-MicrosoftSignature([string]$Path) {
    $sig = Get-AuthenticodeSignature -LiteralPath $Path
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation(?:,|$)') {
        throw "Invalid Microsoft signature on Visual C++ prerequisite: $Path"
    }
}
if (Test-Path -LiteralPath $Destination -PathType Leaf) {
    Assert-MicrosoftSignature $Destination
    Write-Output 'Using verified Microsoft Visual C++ x64 installer'
    return
}
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null
$partial = "$Destination.download"
try {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $partial
    Assert-MicrosoftSignature $partial
    Move-Item -LiteralPath $partial -Destination $Destination -Force
} finally {
    if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
}
Write-Output 'Microsoft Visual C++ x64 installer downloaded and signature verified'

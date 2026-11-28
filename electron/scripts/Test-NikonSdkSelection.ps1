#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'resources/nikon/Resolve-NikonSdk.ps1')
$temp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N'))
$oldOverride = $env:HAPPYPIX_NIKON_SDK_DIR
$oldLegacy = $env:NIKON_SDK_DIR
try {
    $scripts = Join-Path $temp 'resources/nikon'
    $bundled = Join-Path $scripts 'type0016/x64'
    $external = Join-Path $temp 'external'
    New-Item -ItemType Directory -Path $bundled -Force | Out-Null
    New-Item -ItemType Directory -Path $external -Force | Out-Null
    $names = @('Type0016.md3', 'NkdPTP.dll', 'NkRoyalmile.dll', 'dnssd.dll')
    foreach ($name in $names) {
        New-Item -ItemType File -Path (Join-Path $bundled $name) | Out-Null
        New-Item -ItemType File -Path (Join-Path $external $name) | Out-Null
    }
    New-Item -ItemType File -Path (Join-Path $scripts 'ControlServiceLayer.dll') | Out-Null
    New-Item -ItemType File -Path (Join-Path $scripts 'Type0016.md3') | Out-Null
    $env:HAPPYPIX_NIKON_SDK_DIR = $external
    $env:NIKON_SDK_DIR = $external
    if ((Resolve-HappyPixNikonSdk -ScriptDir $scripts) -ne $bundled) { throw 'External SDK override was not ignored' }
    foreach ($name in $names) {
        Remove-Item -LiteralPath (Join-Path $bundled $name)
        $failed = $false
        try { Resolve-HappyPixNikonSdk -ScriptDir $scripts | Out-Null } catch {
            $failed = $_.Exception.Message.Contains('Missing bundled Nikon SDK file')
        }
        if (-not $failed) { throw "Missing $name must fail without a fallback" }
        New-Item -ItemType File -Path (Join-Path $bundled $name) | Out-Null
    }
    Write-Output 'Bundled-only SDK selection tests passed; overrides and fallbacks disabled'
} finally {
    $env:HAPPYPIX_NIKON_SDK_DIR = $oldOverride
    $env:NIKON_SDK_DIR = $oldLegacy
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}

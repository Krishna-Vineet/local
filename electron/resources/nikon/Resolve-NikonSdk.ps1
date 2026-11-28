# Only the app-bundled, isolated Type0016 x64 package is allowed.
function Resolve-HappyPixNikonSdk {
    param([string]$ScriptDir)
    $bundled = Join-Path $ScriptDir 'type0016\x64'
    foreach ($name in @('Type0016.md3', 'NkdPTP.dll', 'NkRoyalmile.dll', 'dnssd.dll')) {
        if (-not (Test-Path -LiteralPath (Join-Path $bundled $name) -PathType Leaf)) {
            throw "Missing bundled Nikon SDK file: $name in $bundled. Restore the app resources; external SDK paths and fallbacks are disabled."
        }
    }
    return $bundled
}

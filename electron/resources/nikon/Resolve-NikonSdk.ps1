# Shared, side-effect-free SDK discovery. Search only the explicitly selected folder
# or C:\NikonD5600SDK; never scan the whole drive or mix vendor DLL versions.
function Find-HappyPixType0016 {
    param([string]$Root)
    if (-not (Test-Path -LiteralPath $Root -PathType Container)) { return }
    if (Test-Path -LiteralPath (Join-Path $Root 'Type0016.md3') -PathType Leaf) {
        return (Resolve-Path -LiteralPath $Root).Path
    }
    $matches = @(Get-ChildItem -LiteralPath $Root -Filter 'Type0016.md3' -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Directory.Name -eq 'x64' } |
        ForEach-Object { $_.Directory.FullName } | Sort-Object -Unique)
    if ($matches.Count -gt 1) { throw "Multiple Type0016 x64 packages found under $Root. Set HAPPYPIX_NIKON_SDK_DIR to the exact x64 folder you want." }
    if ($matches.Count -eq 1) { return $matches[0] }
}

function Resolve-HappyPixNikonSdk {
    param([string]$ScriptDir, [string]$Override, [string]$SearchRoot)
    if (-not [string]::IsNullOrWhiteSpace($Override)) {
        $expanded = [Environment]::ExpandEnvironmentVariables($Override.Trim().Trim('"'))
        if (-not (Test-Path -LiteralPath $expanded -PathType Container)) { throw "Nikon SDK directory does not exist: $expanded" }
        $selected = (Resolve-Path -LiteralPath $expanded).Path
        $maid = Find-HappyPixType0016 -Root $selected
        if ($maid) { return $maid }
        if (Test-Path -LiteralPath (Join-Path $selected 'ControlServiceLayer.dll') -PathType Leaf) { return $selected }
        throw "No supported SDK in $selected. Select the Type0016 Win/Binary Files/x64 folder, or its extracted parent folder."
    }
    # Keep the Type0016 DLL set isolated from the legacy unified SDK files.
    $bundled = Join-Path $ScriptDir 'type0016\x64'
    if (Test-Path -LiteralPath (Join-Path $bundled 'Type0016.md3') -PathType Leaf) { return $bundled }
    if (Test-Path -LiteralPath (Join-Path $ScriptDir 'Type0016.md3') -PathType Leaf) { return $ScriptDir }
    if (-not [string]::IsNullOrWhiteSpace($SearchRoot)) {
        $maid = Find-HappyPixType0016 -Root $SearchRoot
        if ($maid) { return $maid }
    }
    return $ScriptDir
}

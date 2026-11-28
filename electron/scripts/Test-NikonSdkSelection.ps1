#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'resources/nikon/Resolve-NikonSdk.ps1')
$temp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N'))
function Assert-Equal($actual, $expected) { if ($actual -ne $expected) { throw "Expected '$expected', got '$actual'" } }
try {
    $bundled = Join-Path $temp 'bundled'
    $download = Join-Path $temp 'download'
    $x64 = Join-Path $download 'Module/Win/Binary Files/x64'
    $x86 = Join-Path $download 'Module/Win/Binary Files/x86'
    foreach ($dir in @($bundled, $x64, $x86)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $x64 = (Resolve-Path -LiteralPath $x64).Path
    New-Item -ItemType File -Path (Join-Path $bundled 'ControlServiceLayer.dll') | Out-Null
    foreach ($dir in @($x64, $x86)) { New-Item -ItemType File -Path (Join-Path $dir 'Type0016.md3') | Out-Null }
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled '' $download) $x64
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled $download '') $x64
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled $x64 '') $x64
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled $bundled $download) $bundled
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled '' (Join-Path $temp 'absent')) $bundled
    $failed=$false
    try { Resolve-HappyPixNikonSdk $bundled (Join-Path $temp 'absent') '' | Out-Null } catch { $failed=$true }
    if (-not $failed) { throw 'Missing explicit SDK must fail, not silently load bundled DLLs' }
    $other = Join-Path $download 'Other/Win/x64'
    New-Item -ItemType Directory -Path $other -Force | Out-Null
    New-Item -ItemType File -Path (Join-Path $other 'Type0016.md3') | Out-Null
    $failed=$false
    try { Resolve-HappyPixNikonSdk $bundled '' $download | Out-Null } catch { $failed=$true }
    if (-not $failed) { throw 'Ambiguous SDK packages must not be selected arbitrarily' }
    # Bundled SDK takes precedence even over missing/ambiguous legacy C-drive installs.
    $local = Join-Path $bundled 'type0016/x64'
    New-Item -ItemType Directory -Path $local -Force | Out-Null
    New-Item -ItemType File -Path (Join-Path $local 'Type0016.md3') | Out-Null
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled '' $download) $local
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled '' (Join-Path $temp 'absent')) $local
    Assert-Equal (Resolve-HappyPixNikonSdk $bundled $x64 $download) $x64
    $source = [IO.File]::ReadAllText((Join-Path $root 'resources/nikon/NikonBridge.ps1'))
    $match = [regex]::Match($source, '(?s)\$csharpCode = @''\r?\n(.*?)\r?\n''@')
    if (-not $match.Success) { throw 'Legacy C# host source not found' }
    Add-Type -TypeDefinition $match.Groups[1].Value -Language CSharp
    Write-Output 'SDK selection tests and legacy C# compilation passed'
} finally { if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force } }

#Requires -Version 5.1
# Load/export test only, NOT a real camera capture test.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'resources/nikon/Resolve-NikonSdk.ps1')
$scripts = Join-Path $root 'resources/nikon'
$sdk = Resolve-HappyPixNikonSdk -ScriptDir $scripts -Override '' -SearchRoot 'Z:\nonexistent-sdk'
$expected = Join-Path $scripts 'type0016\x64'
if ($sdk -ne $expected) { throw "Expected bundled SDK, got $sdk" }
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class BundledNikonLoader {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr LoadLibrary(string p);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p);
  [DllImport("kernel32.dll")] public static extern bool FreeLibrary(IntPtr h);
  [DllImport("kernel32.dll")] public static extern IntPtr GetProcAddress(IntPtr h, string name);
}
'@
[BundledNikonLoader]::SetDllDirectory($sdk) | Out-Null
$module = [BundledNikonLoader]::LoadLibrary((Join-Path $sdk 'Type0016.md3'))
if ($module -eq [IntPtr]::Zero) { throw "Bundled Nikon LoadLibrary failed: $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }
try {
    if ([BundledNikonLoader]::GetProcAddress($module, 'MAIDEntryPoint') -eq [IntPtr]::Zero) { throw 'Missing MAIDEntryPoint' }
} finally { [BundledNikonLoader]::FreeLibrary($module) | Out-Null }
Write-Output 'Real bundled Nikon module loads and exports MAIDEntryPoint (no hardware attached)'

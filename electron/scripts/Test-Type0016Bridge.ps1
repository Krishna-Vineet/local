#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$production = [IO.File]::ReadAllText((Join-Path $root 'resources/nikon/Type0016Bridge.cs'))
$tests = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Type0016Bridge.Tests.cs'))
Add-Type -TypeDefinition ($production + [Environment]::NewLine + $tests) -Language CSharp
[Type0016Bridge]::RunMockTests()

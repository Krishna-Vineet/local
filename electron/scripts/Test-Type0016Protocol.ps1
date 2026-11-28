#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$temp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N'))
$process = $null
function Read-Reply($reader) {
    $pending = $reader.ReadLineAsync()
    if (-not $pending.Wait(15000)) { throw 'Timed out waiting for bridge JSON reply' }
    $line = $pending.Result
    if ($null -eq $line) { throw 'Bridge stdout closed before reply' }
    return ($line | ConvertFrom-Json)
}
try {
    New-Item -ItemType Directory -Path $temp | Out-Null
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    $vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (-not $vs) { throw 'Windows protocol test requires Visual C++ build tools' }
    $vcvars = Join-Path $vs 'VC/Auxiliary/Build/vcvars64.bat'
    & cmd /c "`"$vcvars`" >nul && set" | ForEach-Object {
        $parts = $_ -split '=', 2
        if ($parts.Count -eq 2 -and $parts[0]) { [Environment]::SetEnvironmentVariable($parts[0], $parts[1], 'Process') }
    }
    $fixture = Join-Path $PSScriptRoot 'Type0016ProtocolFixture.cpp'
    & cl /nologo /LD /MT /EHsc "/Fo$temp/fixture.obj" "/Fe$temp/Type0016.md3" $fixture /link "/OUT:$temp/Type0016.md3"
    if ($LASTEXITCODE -ne 0) { throw 'Native protocol fixture build failed' }
    foreach ($file in @('NkdPTP.dll','NkRoyalmile.dll','dnssd.dll')) { New-Item -ItemType File -Path (Join-Path $temp $file) | Out-Null }
    $staged = Join-Path $temp 'app-resources'
    $sdk = Join-Path $staged 'type0016/x64'
    New-Item -ItemType Directory -Path $sdk -Force | Out-Null
    Copy-Item (Join-Path $temp '*.md3') $sdk
    Copy-Item (Join-Path $temp '*.dll') $sdk
    foreach ($name in @('NikonBridge.ps1', 'Type0016Bridge.ps1', 'Type0016Bridge.cs', 'Resolve-NikonSdk.ps1')) {
        Copy-Item (Join-Path $root "resources/nikon/$name") $staged
    }
    foreach ($script in @('Type0016Bridge.ps1', 'NikonBridge.ps1')) {
        $info = New-Object Diagnostics.ProcessStartInfo
        $info.FileName = 'powershell.exe'
        $scriptPath = Join-Path $staged $script
        $info.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$scriptPath`""
        if ($script -eq 'Type0016Bridge.ps1') { $info.Arguments += " -SdkDir `"$temp`"" }
        $info.UseShellExecute = $false
        $info.RedirectStandardInput = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        $process = [Diagnostics.Process]::Start($info)
        $errors = $process.StandardError.ReadToEndAsync()
        try {
            $ready = Read-Reply $process.StandardOutput
            if ($ready.id -ne 0 -or -not $ready.ok -or -not $ready.data.ready) { throw "Bad ready handshake: $($ready | ConvertTo-Json -Compress)" }
            $id = 1
            foreach ($command in @('init','devices','shutdown')) {
                $process.StandardInput.WriteLine((@{id=$id; cmd=$command} | ConvertTo-Json -Compress))
                $process.StandardInput.Flush()
                $reply = Read-Reply $process.StandardOutput
                if ($reply.id -ne $id -or -not $reply.ok) { throw "Bad $command reply: $($reply | ConvertTo-Json -Compress)" }
                if ($command -eq 'init' -and $reply.data.api -ne 'MAIDEntryPoint') { throw 'Wrong SDK API' }
                $id++
            }
            if (-not $process.WaitForExit(15000)) { throw 'Host did not exit after shutdown' }
            if ($process.ExitCode -ne 0) { throw "Host exit code $($process.ExitCode)" }
            Write-Output "$script native ABI / redirected JSON protocol passed"
        } catch {
            if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
            Write-Output $errors.Result
            throw
        }
        $process.Dispose(); $process = $null
    }
    # Force a real LoadLibrary failure; it must survive the wrapper as exit 1 + JSON/stderr.
    [IO.File]::WriteAllText((Join-Path $sdk 'Type0016.md3'), 'invalid native module')
    $process = [Diagnostics.Process]::Start($info) # last info launches NikonBridge.ps1
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit(15000)) { throw 'Startup error did not exit promptly' }
    if ($process.ExitCode -eq 0) { throw 'Startup error was incorrectly reported as exit 0' }
    if ($stdout.Result -notmatch 'LoadLibrary failed' -or $stderr.Result -notmatch 'FATAL') { throw "Missing native startup diagnostic: $($stdout.Result) $($stderr.Result)" }
    Write-Output 'Startup failure propagation passed'
} finally {
    if ($null -ne $process) { if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }; $process.Dispose() }
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}

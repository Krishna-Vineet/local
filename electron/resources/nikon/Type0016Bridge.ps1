#Requires -Version 5.1
# Persistent line-JSON host. All MAID entry calls and Async pumping stay on this thread.
param([string]$SdkDir, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'
$camera = $null
$phase = 'compiling C# host'
try {
    [Console]::Error.WriteLine("[Type0016] $phase")
    Add-Type -Path (Join-Path $PSScriptRoot 'Type0016Bridge.cs')
    [Type0016Bridge]::VerifyLayout()
    if ($SelfTest) { Write-Output 'Type0016 C# compilation and MAID x64 ABI checks passed'; return }
    if ([string]::IsNullOrWhiteSpace($SdkDir)) { throw 'Type0016 SDK directory is required' }
    foreach ($name in @('Type0016.md3','NkdPTP.dll','NkRoyalmile.dll','dnssd.dll')) {
        if (-not (Test-Path -LiteralPath (Join-Path $SdkDir $name) -PathType Leaf)) { throw "Missing Type0016 x64 dependency: $name in $SdkDir" }
    }
    $phase = "loading Type0016 module from $SdkDir"
    [Console]::Error.WriteLine("[Type0016] $phase")
    $camera = [Type0016Bridge]::new($SdkDir)
    $phase = 'command loop'
    [Console]::Error.WriteLine('[Type0016] Module initialized; sending ready handshake')
    [Console]::Out.WriteLine('{"id":0,"ok":true,"data":{"ready":true}}')
    [Console]::Out.Flush()
    $running = $true
    while ($running) {
        $read = [Type0016Bridge]::ReadCommand()
        while (-not $read.IsCompleted) { $camera.Pump(); Start-Sleep -Milliseconds 20 }
        $line = $read.GetAwaiter().GetResult()
        if ($null -eq $line) { [Console]::Error.WriteLine('[Type0016] stdin closed; shutting down'); break }
        $requestId = 0
        try {
            $request = $line | ConvertFrom-Json
            $requestId = [int]$request.id
            $data = @{}
            switch ($request.cmd) {
                'init' { $data = @{ sdkDir=$SdkDir; sdkVersion='Type0016 MAID'; processBits=64; api='MAIDEntryPoint' } }
                'devices' {
                    $devices = @($camera.Devices() | ForEach-Object { @{ id=$_; name='Nikon D5600 / Type0016'; available=$true; version='Type0016' } })
                    $data = @{ devices=$devices }
                }
                'connect' {
                    $ids = @($camera.Devices())
                    if ($ids.Count -eq 0) { throw 'Type0016 found no connected camera. Check USB and camera power, then Retry camera.' }
                    $deviceId = $ids[0]
                    if ($null -ne $request.deviceId) {
                        if ($ids -notcontains [uint32]$request.deviceId) { throw 'Requested Type0016 camera is no longer present' }
                        $deviceId = [uint32]$request.deviceId
                    }
                    $camera.Connect($deviceId)
                    $data = @{ connected=$true; name=$camera.Model; id=$camera.DeviceId }
                }
                'disconnect' { $camera.Disconnect(); $data=@{ disconnected=$true } }
                'status' {
                    $null = $camera.Devices()
                    $data=@{ sdkInitialized=$true; connected=$camera.Connected; model=$camera.Model; liveView=$camera.LiveView; batteryPct=$null }
                }
                'liveview_start' { $camera.SetLiveView($true); $data=@{ started=$true } }
                'liveview_stop' { if ($camera.Connected) { $camera.SetLiveView($false) }; $data=@{ stopped=$true } }
                'liveview_frame' { $data=@{ frame=$camera.Frame(); count=0 } }
                'autofocus' { $camera.Autofocus(); $data=@{ focused=$true } }
                'capabilities' { $data=@{ haveLiveView=$camera.Connected; isBusy=$false } }
                'capture' { $data=@{ captured=$true; path=$camera.Capture() } }
                'read_image' {
                    $bytes=[IO.File]::ReadAllBytes([string]$request.path)
                    $data=@{ dataUrl=('data:image/jpeg;base64,'+[Convert]::ToBase64String($bytes)); size=$bytes.Length; ext='jpg' }
                }
                'shutdown' { $running=$false; $data=@{ shutdown=$true } }
                default { throw "Type0016 does not implement command: $($request.cmd)" }
            }
            $response=@{ id=$requestId; ok=$true; data=$data }
        } catch {
            $failure = $_.Exception
            while ($null -ne $failure.InnerException) { $failure = $failure.InnerException }
            [Console]::Error.WriteLine("[Type0016] Request failed id=$requestId cmd=$($request.cmd): $($failure.Message)")
            $response=@{ id=$requestId; ok=$false; error=$failure.Message }
        }
        [Console]::Out.WriteLine(($response | ConvertTo-Json -Depth 8 -Compress))
        [Console]::Out.Flush()
    }
} catch {
    if ($SelfTest) { throw }
    $detail = "Type0016 startup/runtime failure while ${phase}: $($_.Exception.Message)"
    [Console]::Error.WriteLine("[Type0016] FATAL: $detail")
    [Console]::Error.WriteLine($_.Exception.ToString())
    [Console]::Out.WriteLine((@{ id=0; ok=$false; error=$detail } | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
    exit 1
} finally {
    if ($null -ne $camera) {
        try { $camera.Dispose() } catch { [Console]::Error.WriteLine("[Type0016] cleanup failed: $($_.Exception.Message)") }
    }
}

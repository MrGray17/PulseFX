[CmdletBinding()]
param([Parameter(Mandatory)][string]$HostPath)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$HostPath=(Resolve-Path $HostPath).Path
$root=Join-Path ([IO.Path]::GetTempPath()) ("pulsefx-daemon-"+[guid]::NewGuid())
New-Item -ItemType Directory $root | Out-Null
$previousState=$env:PULSEFX_ENGINE_STATE_FILE
$previousSource=$env:PULSEFX_EXTERNAL_SOURCE
$env:PULSEFX_ENGINE_STATE_FILE=Join-Path $root 'engine.commands'
$env:PULSEFX_EXTERNAL_SOURCE="PulseFX CI missing endpoint $([guid]::NewGuid())"
$supervisor=$null
$workerPid=0
$endpointFile=Join-Path $root 'endpoint.txt'
$endpointProcess=Start-Process -FilePath $HostPath -ArgumentList '--endpoint' -NoNewWindow -Wait -PassThru -RedirectStandardOutput $endpointFile
$pipePath=(Get-Content -LiteralPath $endpointFile -Raw).Trim()
if($endpointProcess.ExitCode -ne 0 -or -not $pipePath.StartsWith('\\.\pipe\')) {throw 'Could not resolve background endpoint'}
$pipeName=$pipePath.Substring(9)
function Send-Command([string]$command,[int]$timeout=1000) {
    $pipe=[IO.Pipes.NamedPipeClientStream]::new('.', $pipeName,[IO.Pipes.PipeDirection]::InOut)
    try {
        $pipe.Connect($timeout)
        $bytes=[Text.Encoding]::UTF8.GetBytes($command + [char]10)
        $pipe.Write($bytes,0,$bytes.Length)
        $pipe.Flush()
        $reader=[IO.StreamReader]::new($pipe,[Text.Encoding]::UTF8)
        $read=$reader.ReadLineAsync()
        if(-not $read.Wait(15000)){throw 'Timed out reading engine reply'}
        return ($read.Result | ConvertFrom-Json)
    } finally {$pipe.Dispose()}
}
function Wait-Status {
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do {
        try {$s=Send-Command 'status';if($s.ok){return $s}} catch {}
        Start-Sleep -Milliseconds 100
    } while([DateTime]::UtcNow -lt $deadline)
    throw 'Background engine did not become ready'
}
try {
    $check=Start-Process -FilePath $HostPath -ArgumentList '--check-stopped' -Wait -PassThru -NoNewWindow
    if($check.ExitCode -ne 0){throw 'Test requires no existing background engine'}
    $supervisor=Start-Process -FilePath $HostPath -ArgumentList '--supervise' -WindowStyle Hidden -PassThru
    $first=Wait-Status
    $workerPid=[int]$first.enginePid
    if(-not (Send-Command 'preamp 2.5').ok){throw 'Control update failed'}
    if(-not (Send-Command 'mode manual').ok){throw 'Mode update failed'}
    if(-not (Send-Command 'enabled false').ok){throw 'Bypass update failed'}
    if(-not (Send-Command 'headphone_profile_named "test/model" "Test model" test-revision -4 1 PK 1000 1 -2').ok){throw 'Named headphone update failed'}
    if(-not (Send-Command 'engine_ready 1').ok){throw 'Initialization completion update failed'}
    # Every request above used a separate client that closed its connection.
    $next=Wait-Status
    if($next.enginePid -ne $first.enginePid -or $next.controls.preampDb -ne 2.5 -or $next.controls.enabled -ne $false){throw 'Engine lost state on client disconnect'}
    $journal=Send-Command 'daemon_state'
    if($journal.commands.Count -ne 5){throw 'Wrong acknowledged journal count'}
    $headphone=@($journal.commands | Where-Object {$_.name -eq 'headphone_profile_named'})
    if($headphone.Count -ne 1 -or $headphone[0].args[0] -ne 'test/model'){throw 'Headphone identity was not journaled atomically'}
    $duplicate=Start-Process -FilePath $HostPath -ArgumentList '--supervise' -WindowStyle Hidden -PassThru
    if(-not $duplicate.WaitForExit(5000)){Stop-Process -Id $duplicate.Id -Force;throw 'Duplicate supervisor did not exit'}
    if($duplicate.ExitCode -ne 0){throw 'Duplicate supervisor returned an error'}
    Stop-Process -Id $workerPid -Force
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do {
        $restarted=Wait-Status
        if($restarted.enginePid -ne $workerPid){break}
        Start-Sleep -Milliseconds 100
    }while([DateTime]::UtcNow -lt $deadline)
    if($restarted.enginePid -eq $workerPid){throw 'Supervisor did not restart crashed worker'}
    $workerPid=[int]$restarted.enginePid
    if($restarted.controls.preampDb -ne 2.5 -or $restarted.controls.mode -ne 'manual' -or $restarted.controls.enabled -ne $false){throw 'Worker did not restore persistent settings'}
    if(-not (Send-Command 'quit').ok){throw 'Engine refused safe stop on CI'}
    if(-not $supervisor.WaitForExit(10000)){throw 'Supervisor restarted after explicit stop'}
    if($supervisor.ExitCode -ne 0){throw 'Supervisor did not exit cleanly'}
    $check=Start-Process -FilePath $HostPath -ArgumentList '--check-stopped' -Wait -PassThru -NoNewWindow
    if($check.ExitCode -ne 0){throw 'Engine still running after stop'}
    Write-Host 'Independent engine reconnect, state persistence, duplicate prevention and crash recovery passed.'
} finally {
    if($supervisor -and -not $supervisor.HasExited){Stop-Process -Id $supervisor.Id -Force -ErrorAction SilentlyContinue}
    if($workerPid){Stop-Process -Id $workerPid -Force -ErrorAction SilentlyContinue}
    $env:PULSEFX_ENGINE_STATE_FILE=$previousState
    $env:PULSEFX_EXTERNAL_SOURCE=$previousSource
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

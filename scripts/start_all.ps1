param(
    [string]$HostAddr = "127.0.0.1",
    [ValidateRange(1,65535)][int]$Port = 8000,
    [ValidateSet("auto","local","cloud","demo")][string]$Mode = "auto",
    [switch]$Reload,
    [switch]$Open
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "python_runtime.ps1")
$Runtime = Get-FeelingRuntime -Project $Root
$Python = $Runtime.Python
$PreviousPythonPath = $env:PYTHONPATH
$PreviousMode = $env:FEELING_MODE
$PreviousDemo = $env:DEMO_MODE

Push-Location -LiteralPath $Root
try {
    if ($Runtime.Path) { $env:PYTHONPATH = $Runtime.Path }
    if ($Mode -ne "auto") {
        $env:FEELING_MODE = $Mode
        $env:DEMO_MODE = if ($Mode -eq "demo") { "1" } else { "0" }
    }
    $Active = & $Python -X utf8 -c "from backend.config import settings as s; print('local' if s.local_mode else 'demo' if s.demo_mode else 'cloud')"
    if ($LASTEXITCODE -ne 0) { throw "Unable to load Feeling Agent. Check requirements.txt." }
    Write-Host "Feeling Agent ($Active)  http://${HostAddr}:${Port}/" -ForegroundColor Cyan
    $Options = @("--host",$HostAddr,"--port","$Port")
    if ($Reload) { $Options += "--reload" }
    if ($Open) { $Options += "--open" }
    & $Python -X utf8 -m scripts.run_desktop @Options
    if ($LASTEXITCODE -notin @(0,130,-1073741510)) { throw "Feeling Agent exited with code $LASTEXITCODE." }
} finally {
    $env:PYTHONPATH = $PreviousPythonPath
    $env:FEELING_MODE = $PreviousMode
    $env:DEMO_MODE = $PreviousDemo
    Pop-Location
}

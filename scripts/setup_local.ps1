# Install into an isolated environment and leave cloud API settings intact.
[CmdletBinding()]
param([switch]$VerifyOnly, [switch]$Activate, [switch]$IncludeVoiceDesign)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "python_runtime.ps1")
$Runtime = Get-FeelingRuntime -Project $Root
$App = $Runtime.Python
$Engine = Join-Path $Root "engines\python\Scripts\python.exe"
$PreviousPath = $env:PYTHONPATH

function Invoke-FeelingPython {
    param([string]$Interpreter, [string[]]$Arguments)
    & $Interpreter @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Feeling Agent local setup failed during $($Arguments -join ' ')" }
}
Push-Location -LiteralPath $Root
try {
    if ($Runtime.Path) { $env:PYTHONPATH = $Runtime.Path }
    $SpeechPacks = @()
    if ($IncludeVoiceDesign) { $SpeechPacks += "--design" }
    $CorePacks = @("downloads","chat","listen")
    if (!$VerifyOnly) {
        if (!(Test-Path -LiteralPath $Engine)) {
            Invoke-FeelingPython $App @("-I","-m","venv","engines/python")
        }
        $Pip = @("-I","-m","pip","--disable-pip-version-check","install","--timeout","120","--prefer-binary")
        Invoke-FeelingPython $Engine ($Pip + @("--index-url","https://download.pytorch.org/whl/cu128","--no-deps","torch==2.10.0+cu128","torchaudio==2.10.0+cu128"))
        $Depot = if (Test-Path -LiteralPath "engines/wheels") { @("--find-links","engines/wheels") } else { @() }
        Invoke-FeelingPython $Engine ($Pip + $Depot + @("-r","scripts/local-audio.txt","-c","scripts/local-win312.lock"))
        Invoke-FeelingPython $App (@("-X","utf8","-u","scripts/fetch_local.py") + $CorePacks)
        Invoke-FeelingPython $App (@("-X","utf8","-u","-m","scripts.fetch_voices") + $SpeechPacks)
    }
    Invoke-FeelingPython $Engine @("-I","-m","pip","check")
    Invoke-FeelingPython $App (@("-X","utf8","scripts/fetch_local.py","--verify") + $CorePacks)
    Invoke-FeelingPython $App (@("-X","utf8","-m","scripts.fetch_voices","--verify") + $SpeechPacks)
    Invoke-FeelingPython $App @("-X","utf8","-c","from scripts.voice_cast import read_cast; print('Verified studio voices',len(read_cast()))")
    Invoke-FeelingPython $App @("-X","utf8","-u","-m","scripts.check_local")
    if ($Activate) {
        [IO.File]::WriteAllText((Join-Path $Root "engines\use-local"),"local")
        Write-Host "Local mode is active. Run Feeling-Local.cmd to open the app." -ForegroundColor Green
    }
} finally {
    $env:PYTHONPATH = $PreviousPath
    Pop-Location
}

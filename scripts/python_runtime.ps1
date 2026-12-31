# Common interpreter lookup. A venv copied from another PC may have a
# launcher but no matching base Python. Never add its packages to another ABI.
function Get-FeelingRuntime {
    param([Parameter(Mandatory)][string]$Project)
    $Venv = Join-Path $Project ".venv"
    $Python = Join-Path $Venv "Scripts\python.exe"
    $Metadata = Join-Path $Venv "pyvenv.cfg"
    $Config = @{}
    if ((Test-Path -LiteralPath $Python) -and (Test-Path -LiteralPath $Metadata)) {
        foreach ($Line in Get-Content -LiteralPath $Metadata) {
            if ($Line -match '^(home|version)\s*=\s*(.+)$') {
                $Config[$Matches[1]] = $Matches[2].Trim()
            }
        }
        if ($Config.home -and (Test-Path -LiteralPath (Join-Path $Config.home "python.exe"))) {
            return @{ Python = $Python ; Path = $null }
        }
    }
    $Bundled = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
    $System = Get-Command python.exe -CommandType Application -ErrorAction SilentlyContinue |
        Where-Object { $_.Source -notlike "*WindowsApps*" } | Select-Object -First 1
    $Candidates = @($Bundled, $System.Source) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    foreach ($Runtime in $Candidates) {
        $Version = & $Runtime -I -c "import sys; print('%d.%d' % sys.version_info[:2])"
        if ($Config.version -and $Config.version -like "$Version.*") {
            return @{ Python = $Runtime ; Path = Join-Path $Venv "Lib\site-packages" }
        }
        if (!$Config.version -and $Version -in @("3.11","3.12")) {
            return @{ Python = $Runtime ; Path = $null }
        }
    }
    throw "No matching Python. Create .venv with Python 3.12 x64 and run pip install -r requirements.txt."
}

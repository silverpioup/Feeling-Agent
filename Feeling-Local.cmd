@echo off
setlocal
cd /d "%~dp0"
set "SHELLBIN=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%SHELLBIN%" set "SHELLBIN=powershell.exe"
"%SHELLBIN%" -NoLogo -NoProfile -File "%~dp0scripts\start_all.ps1" -Mode local -Open
if errorlevel 1 pause

@echo off
setlocal

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo Starting project from: %ROOT%
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\scripts\launch-project.ps1"
exit /b %ERRORLEVEL%

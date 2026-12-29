@echo off
setlocal
set "EXPORTDOCMANAGER_PS_SCRIPT=%~dp0build-single-window-station.ps1"
"%~dp0lib\run-powershell-entry.cmd" %*

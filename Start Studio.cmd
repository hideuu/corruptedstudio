@echo off
title Corrupted.bit Studio (close this window to stop Studio)
cd /d "%~dp0app"
where node >nul 2>nul
if errorlevel 1 (
  set "PROBLEM=Studio needs Node.js. Install it from nodejs.org, then open Studio again."
  goto problem
)
node server.cjs --clips
if %errorlevel% equ 1 (
  set "PROBLEM=Studio could not start. Another program may be using its port, or a file is missing. Ask Claude to take a look."
  goto problem
)
exit /b 0

:problem
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show($env:PROBLEM, 'Corrupted.bit Studio')"
exit /b 1

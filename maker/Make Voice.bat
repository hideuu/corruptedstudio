@echo off
title Make Voice
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this computer. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if "%~1"=="" (node "%~dp0voice.cjs") else (node "%~dp0voice.cjs" "%~1")
echo.
echo Want another take? Just run this again.
pause

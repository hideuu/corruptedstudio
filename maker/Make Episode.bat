@echo off
setlocal
title Make Episode
if "%~1"=="" (
  echo Drag an episode folder onto this file.
  echo The folder needs episode.js from Claude, and your voice recording.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this computer. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if exist "%~1\report.txt" del "%~1\report.txt"
node "%~dp0make.cjs" "%~1"
if exist "%~1\player.html" if exist "%~1\short.mp4" start "" "%~1\player.html"
if exist "%~1\report.txt" start "" notepad "%~1\report.txt"
pause

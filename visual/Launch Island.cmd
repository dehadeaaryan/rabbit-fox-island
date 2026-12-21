@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul || (
  echo Please install Node.js 22.12 or later to run Rabbit Fox Island.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm.cmd run dev -- --open
if errorlevel 1 pause

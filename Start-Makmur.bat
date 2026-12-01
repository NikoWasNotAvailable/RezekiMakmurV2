@echo off
setlocal
cd /d "%~dp0"

where nvm >nul 2>nul
if errorlevel 1 (
  echo nvm-windows was not found. Install nvm and Node 20, then try again.
  pause
  exit /b 1
)

call nvm use 20.19.0
if errorlevel 1 (
  echo Could not activate Node 20.19.0.
  pause
  exit /b 1
)

curl.exe -fsS http://127.0.0.1:3000/api/health >nul 2>nul
if not errorlevel 1 (
  echo The app is already running. Opening the invoice page.
  start "" "http://127.0.0.1:3000/invoice.html"
  exit /b 0
)

start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" "http://127.0.0.1:3000/invoice.html""
npm start
pause

@echo off
setlocal
cd /d "%~dp0"

where nvm >nul 2>nul
if not errorlevel 1 call nvm use 20.19.0

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 was not found. Install Node.js 20 or nvm-windows with Node 20, then try again.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node" 2^>nul') do set "NODE_MAJOR=%%V"
if not "%NODE_MAJOR%"=="20" (
  echo This app requires Node.js 20.x. Current version:
  node --version
  pause
  exit /b 1
)

curl.exe -fsS http://127.0.0.1:3000/api/health >nul 2>nul
if not errorlevel 1 (
  echo The app is already running. Opening the product page.
  start "" "http://127.0.0.1:3000/"
  exit /b 0
)

echo Starting Rezeki Makmur...
start "Rezeki Makmur Server" cmd /k "npm start"
call :wait_for_server
if errorlevel 1 (
  echo The app did not become ready within 30 seconds. Check the Rezeki Makmur Server window for errors.
  pause
  exit /b 1
)

echo The app is ready. Opening the product page.
start "" "http://127.0.0.1:3000/"
exit /b 0

:wait_for_server
for /l %%I in (1,1,30) do (
  curl.exe -fsS --max-time 1 http://127.0.0.1:3000/api/health >nul 2>nul
  if not errorlevel 1 exit /b 0
  timeout /t 1 /nobreak >nul
)
exit /b 1

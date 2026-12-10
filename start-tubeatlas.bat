@echo off
chcp 65001 >nul
title TubeAtlas Clone Launcher

echo ==================================================
echo   Starting TubeAtlas Clone (Backend + Frontend)
echo ==================================================
echo.

echo [1/3] Launching Backend on port 3001...
start "TubeAtlas Backend (Port 3001)" cmd /k "cd /d "%~dp0backend" && npm run dev"

echo [2/3] Launching Frontend on port 5173...
start "TubeAtlas Frontend (Port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo [3/3] Waiting 4 seconds before opening browser...
timeout /t 4 /nobreak >nul

start "" "http://localhost:5173"

echo Done! You can close this launcher window.
exit /b 0

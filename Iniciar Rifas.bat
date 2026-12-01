@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instala Node.js 20 o posterior y vuelve a intentarlo.
  pause
  exit /b 1
)
start "Buena Suerte - servidor" cmd /k node "%~dp0server.js"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4173"
endlocal

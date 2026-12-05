@echo off
chcp 65001 >nul
cd /d "%~dp0"

if exist "%~dp0.node\node-v22.14.0-win-x64\node.exe" (
    set "PATH=%~dp0.node\node-v22.14.0-win-x64;%PATH%"
)

echo ========================================================
echo   TALLER DE MOTOS - Iniciando Servidor de Desarrollo
echo ========================================================

if not exist "%~dp0node_modules" (
    echo Instalando dependencias por primera vez...
    call npm.cmd install
)

echo Abriendo aplicacion en el navegador...
call npm.cmd run dev -- --open
pause

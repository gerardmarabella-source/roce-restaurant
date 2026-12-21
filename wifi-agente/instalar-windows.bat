@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-windows.ps1"
echo.
echo Si arriba ha salido un error, hazle una foto a la pantalla.
pause

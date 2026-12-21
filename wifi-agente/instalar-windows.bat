@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Carpeta: %CD%
if not exist "instalar-windows.ps1" (
  echo.
  echo No encuentro instalar-windows.ps1 en esta carpeta. Esto es lo que hay aqui:
  dir /b
  echo.
  echo Copia la carpeta wifi-agente ENTERA al escritorio. No abras el .bat dentro de un zip ni desde el USB.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File ".\instalar-windows.ps1"
echo.
echo Si arriba ha salido un error, hazle una foto a la pantalla.
pause
